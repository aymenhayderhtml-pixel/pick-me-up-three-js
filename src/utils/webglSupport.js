export function checkWebGLSupport() {
  const result = {
    supported: false,
    version: 0,
    vendor: 'Unknown',
    renderer: 'Unknown',
    error: null
  };

  try {
    const canvas = document.createElement('canvas');
    let gl = canvas.getContext('webgl2');

    if (gl) {
      result.supported = true;
      result.version = 2;
    } else {
      gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
      if (gl) {
        result.supported = true;
        result.version = 1;
      }
    }

    if (gl) {
      const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
      if (debugInfo) {
        result.vendor = gl.getParameter(debugInfo.UNMASKED_VENDOR_WEBGL) || 'Unknown Vendor';
        result.renderer = gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) || 'Unknown Renderer';
      } else {
        result.vendor = gl.getParameter(gl.VENDOR) || 'Unknown Vendor';
        result.renderer = gl.getParameter(gl.RENDERER) || 'Unknown Renderer';
      }
    } else {
      result.error = 'WebGL is not supported by your browser or hardware acceleration is disabled.';
    }
  } catch (err) {
    result.error = `WebGL detection error: ${err.message}`;
  }

  return result;
}
