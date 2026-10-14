/**
 * Vitest setup — mock browser APIs not available in jsdom.
 */
import { beforeEach } from 'vitest'
import { clearAllMemos } from '../src/api/_memo.js'

// The API layer remembers some answers (src/api/_memo.js); one test's stubbed
// response must not answer the next test's request.
beforeEach(() => clearAllMemos())

// jsdom does not ship a `fetch`. Composables like useQuerySchema fire off a
// request during component mount and chain `.then(...)` on the return value,
// so an undefined fetch surfaces as `Cannot read properties of undefined
// (reading 'then')` — which SonarQube's analyze run treats as a test failure.
// Provide a safe no-op that resolves to a non-ok response; individual suites
// still override with vi.stubGlobal when they need to assert on requests.
if (typeof globalThis.fetch !== 'function') {
  globalThis.fetch = () =>
    Promise.resolve({ ok: false, status: 0, json: () => Promise.resolve(null), text: () => Promise.resolve('') })
}

// maplibre-gl calls URL.createObjectURL at module init time to register a worker blob
if (typeof globalThis.URL.createObjectURL === 'undefined') {
  globalThis.URL.createObjectURL = () => 'blob:mock'
}

// jsdom has no Element.scrollTo. RecentlyPublishedCarousel scrolls its track
// on a timer, and a carousel a test leaves mounted fires it after the test:
// "track.scrollTo is not a function", reported against whichever file runs.
if (typeof Element !== 'undefined' && !Element.prototype.scrollTo) {
  Element.prototype.scrollTo = function scrollTo() {}
}

// ResizeObserver is needed by D3 chart components
if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
}

// Sigma.js requires WebGL rendering context globals at import time
if (typeof globalThis.WebGLRenderingContext === 'undefined') {
  globalThis.WebGLRenderingContext = class WebGLRenderingContext {}
}
if (typeof globalThis.WebGL2RenderingContext === 'undefined') {
  globalThis.WebGL2RenderingContext = {
    BOOL: 0x8B56,
    BYTE: 0x1400,
    UNSIGNED_BYTE: 0x1401,
    SHORT: 0x1402,
    UNSIGNED_SHORT: 0x1403,
    INT: 0x1404,
    UNSIGNED_INT: 0x1405,
    FLOAT: 0x1406,
  }
}

// Mock canvas getContext for WebGL
const originalGetContext = HTMLCanvasElement.prototype.getContext
HTMLCanvasElement.prototype.getContext = function (type, ...args) {
  if (type === 'webgl2' || type === 'webgl') {
    return {
      canvas: this,
      drawingBufferWidth: this.width,
      drawingBufferHeight: this.height,
      getExtension: () => null,
      getParameter: (p) => (p === 0x1F02 ? 'Mock WebGL' : 0),
      createShader: () => ({}),
      shaderSource: () => {},
      compileShader: () => {},
      getShaderParameter: () => true,
      createProgram: () => ({}),
      attachShader: () => {},
      linkProgram: () => {},
      getProgramParameter: () => true,
      useProgram: () => {},
      getAttribLocation: () => 0,
      getUniformLocation: () => ({}),
      createBuffer: () => ({}),
      bindBuffer: () => {},
      bufferData: () => {},
      enableVertexAttribArray: () => {},
      vertexAttribPointer: () => {},
      createTexture: () => ({}),
      bindTexture: () => {},
      texImage2D: () => {},
      texParameteri: () => {},
      uniform1i: () => {},
      uniform1f: () => {},
      uniform2f: () => {},
      uniform4f: () => {},
      uniformMatrix3fv: () => {},
      viewport: () => {},
      clear: () => {},
      clearColor: () => {},
      enable: () => {},
      disable: () => {},
      blendFunc: () => {},
      drawArrays: () => {},
      drawElements: () => {},
      createFramebuffer: () => ({}),
      bindFramebuffer: () => {},
      framebufferTexture2D: () => {},
      checkFramebufferStatus: () => 0x8CD5,
      readPixels: () => {},
      pixelStorei: () => {},
      activeTexture: () => {},
      deleteTexture: () => {},
      deleteBuffer: () => {},
      deleteProgram: () => {},
      deleteShader: () => {},
      deleteFramebuffer: () => {},
      scissor: () => {},
      generateMipmap: () => {},
      isContextLost: () => false,
    }
  }
  return originalGetContext.call(this, type, ...args)
}


// Install vue-i18n globally so any component that uses $t in its
// template doesn't have to be passed the plugin explicitly. Tests
// that need a non-English locale can still mount with their own
// `global: { plugins: [makeTestI18n('fr')] }`.
import { config } from '@vue/test-utils'
import { makeTestI18n } from './unit/helpers/i18n.js'

// Assign, never append. This file is evaluated once per test *file*, but
// `config` is a module singleton shared by every file in the process —
// the pool is a single fork (see vitest.config.js). Appending therefore
// accumulated one i18n plugin per file: 203 by the end of the suite, every
// one of them installed on every mount(). Assignment keeps the intent (a
// fresh i18n per file) without the pile-up.
config.global.plugins = [makeTestI18n()]
