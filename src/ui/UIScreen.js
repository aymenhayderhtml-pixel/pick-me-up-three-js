export class UIScreen {
  constructor(id, eventBus, systems = {}) {
    this.id = id;
    this.eventBus = eventBus;
    this.systems = systems;
    this.container = null;
    this.element = null;
    this.isVisible = false;
  }

  mount(container) {
    this.container = container;
    this.element = this.render();
    this.element.classList.add('ui-screen', `ui-screen-${this.id.toLowerCase()}`);
    this.element.style.display = 'none';
    this.container.appendChild(this.element);
    this.onMounted();
  }

  render() {
    const el = document.createElement('div');
    return el;
  }

  onMounted() {}

  show() {
    if (this.isVisible) return;
    this.isVisible = true;
    if (this.element) {
      this.element.style.display = 'flex';
      // Trigger reflow for CSS opacity transition
      void this.element.offsetHeight;
      this.element.classList.add('screen-visible');

      // Accessible heading focus
      const heading = this.element.querySelector('h1, h2, [tabindex="-1"]');
      if (heading) heading.focus();
    }
    this.onShow();
  }

  hide() {
    if (!this.isVisible) return;
    this.isVisible = false;
    if (this.element) {
      this.element.classList.remove('screen-visible');
      setTimeout(() => {
        if (!this.isVisible && this.element) {
          this.element.style.display = 'none';
        }
      }, 200);
    }
    this.onHide();
  }

  onShow() {}
  onHide() {}

  unmount() {
    if (this.element && this.element.parentNode) {
      this.element.parentNode.removeChild(this.element);
    }
    this.element = null;
    this.container = null;
    this.isVisible = false;
  }
}
