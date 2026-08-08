import storyData from '@/data/story/chapter1.json';
import { EventNames } from '@/config/EventNames.js';
import { PortraitForge } from '@/ui/components/PortraitForge.js';
import { PortraitResolver } from '@/ui/components/PortraitResolver.js';
import { logger } from '@/utils/logger.js';

export class StorySystem {
  constructor(eventBus, stateStore, heroSystem) {
    this.eventBus = eventBus;
    this.heroSystem = heroSystem;
    this.sliceHandle = stateStore.registerSlice('story', { seen: [] });
    this.onMissionStarted = this.onMissionStarted.bind(this);
    this.onMissionCompleted = this.onMissionCompleted.bind(this);
    this.eventBus.on(EventNames.MISSION_STARTED, this.onMissionStarted);
    this.eventBus.on(EventNames.MISSION_COMPLETED, this.onMissionCompleted);
    logger.info(`StorySystem initialized with ${storyData.length} scenes.`);
  }
  collectSaveState() { return this.sliceHandle.get(); }
  applySaveState(s) { if (s && typeof s === 'object') this.sliceHandle.update((d) => Object.assign(d, s), 'hydrate_story'); }

  onMissionStarted({ missionId }) { this._tryPlay('mission_pre', missionId); }
  onMissionCompleted({ missionId }) { this._tryPlay('mission_post', missionId); }

  _tryPlay(type, missionId) {
    const seen = this.sliceHandle.get().seen;
    const scene = storyData.find(sc => sc.trigger.type === type && sc.trigger.missionId === missionId && !seen.includes(sc.id));
    if (!scene) return;
    this.sliceHandle.update((d) => { d.seen = [...d.seen, scene.id]; }, 'story_seen');
    this.play(scene);
  }

  play(scene) {
    this.eventBus.emit(EventNames.STORY_SCENE_STARTED, { id: scene.id });
    const overlay = document.createElement('div');
    overlay.className = 'story-overlay';
    overlay.innerHTML = `
      <div class="story-bg" id="story-bg"></div>
      <div class="story-box" id="story-box">
        <div class="story-portrait" id="story-portrait-host"></div>
        <div style="flex:1;">
          <div class="story-speaker" id="story-speaker"></div>
          <div class="story-text" id="story-text"></div>
        </div>
        <span class="story-hint">click ▼</span>
      </div>`;
    document.body.appendChild(overlay);
    PortraitResolver.resolveRegionSplash(scene.bg).then(url => {
      if (url) overlay.querySelector('#story-bg').style.backgroundImage = `url('${url}')`;
    });

    let lineIdx = 0;
    let charIdx = 0;
    let typing = null;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const showLine = () => {
      const line = scene.lines[lineIdx];
      const speakerEl = overlay.querySelector('#story-speaker');
      const textEl = overlay.querySelector('#story-text');
      const host = overlay.querySelector('#story-portrait-host');
      speakerEl.textContent = line.speaker;
      host.innerHTML = '';
      if (line.heroId) {
        const def = this.heroSystem.getDefinition(line.heroId);
        if (def) {
          const img = document.createElement('img');
          img.src = PortraitForge.getPortraitDataUrl(def);
          PortraitResolver.upgrade(img, def);
          host.appendChild(img);
        }
      }
      charIdx = 0;
      if (reduced) { textEl.textContent = line.text; charIdx = line.text.length; return; }
      if (typing) clearInterval(typing);
      typing = setInterval(() => {
        charIdx += 2;
        textEl.textContent = line.text.slice(0, charIdx);
        if (charIdx >= line.text.length) { clearInterval(typing); typing = null; }
      }, 16);
    };

    const advance = () => {
      const line = scene.lines[lineIdx];
      if (typing) { clearInterval(typing); typing = null; overlay.querySelector('#story-text').textContent = line.text; return; }
      lineIdx++;
      if (lineIdx >= scene.lines.length) {
        if (typing) clearInterval(typing);
        overlay.remove();
        this.eventBus.emit(EventNames.STORY_SCENE_ENDED, { id: scene.id });
        return;
      }
      showLine();
    };
    overlay.querySelector('#story-box').addEventListener('click', advance);
    showLine();
  }

  dispose() {
    this.eventBus.off(EventNames.MISSION_STARTED, this.onMissionStarted);
    this.eventBus.off(EventNames.MISSION_COMPLETED, this.onMissionCompleted);
  }
}
