import {bindViewport,defaultView} from './viewport.js';
import {$,$$,clamp,scenes,neutral} from './shared.js';
import './film.js?v=2';
import './matcher.js';
import './stages.js';
import {initOnline} from './online.js?v=2';

// Keep older references to the results and modules sections usable.
function followLegacyLink(){
  const target={'#results':'semantic-slam','#system':'semantic-slam','#modules':'mapper-steps','#reconstruction':'mapper'}[location.hash];
  if(!target)return;
  history.replaceState(history.state,'','#'+target);
  document.getElementById(target).scrollIntoView({behavior:'instant'});
}
window.addEventListener('hashchange',followLegacyLink);
followLegacyLink();

function multiply(a, b) {
  const out = new Float32Array(16);
  for (let col = 0; col < 4; col++) for (let row = 0; row < 4; row++) {
    out[col * 4 + row] = a[row] * b[col * 4] + a[4 + row] * b[col * 4 + 1] + a[8 + row] * b[col * 4 + 2] + a[12 + row] * b[col * 4 + 3];
  }
  return out;
}
function normalize(v) { const l = Math.hypot(...v) || 1; return v.map(x => x / l); }
function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
function cameraMatrix(eye, target, aspect, {zoom,panX,panY}) {
  const z = normalize(eye.map((v, i) => v - target[i]));
  const x = normalize(cross([0, 0, 1], z)), y = cross(z, x);
  const dot = (a, b) => a.reduce((n, v, i) => n + v * b[i], 0);
  const view = new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1]);
  const f = zoom / Math.tan(Math.PI / 9), near = .1, far = 100;
  const projection = new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, -2*panX, 2*panY, (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0]);
  return multiply(projection, view);
}

class PointScene {
  constructor(canvas, options = {}) {
    this.canvas = canvas; scenes.add(this);
    this.defaults = { yaw: -.84, pitch: .88, distance: 14.5, target: [-.6, -.7, .7], ...options };
    this.viewport={...defaultView};
    this.reset(false);
    this.layers = []; this.path = []; this.cursor = null; this.queryIds = null;
    this.active = true; this.dirty = false; this.meshes = new Map();
    this.gl = canvas.getContext('webgl', { alpha: true, antialias: true, preserveDrawingBuffer: true });
    if (this.gl) this.setupGL(); else this.ctx = canvas.getContext('2d');
    this.bindInput();
    new ResizeObserver(() => this.requestRender()).observe(canvas);
    new IntersectionObserver(entries => { this.active = entries[0].isIntersecting; if (this.active) this.requestRender(); }, { rootMargin: '100px' }).observe(canvas);
  }
  setupGL() {
    const gl = this.gl;
    const shader = (type, source) => {
      const s = gl.createShader(type); gl.shaderSource(s, source); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    this.program = gl.createProgram();
    gl.attachShader(this.program, shader(gl.VERTEX_SHADER, `
      precision highp float;
      uniform vec2 u_resolution;
      varying highp vec2 v_center;
      varying mediump float v_radius;
      attribute vec3 a_pos; attribute vec3 a_color; attribute float a_id; attribute float a_flag;
      uniform mat4 u_matrix; uniform float u_opacity; uniform float u_selected; uniform float u_mode;
      uniform float u_scale; uniform float u_line; uniform vec3 u_highlight; varying mediump vec4 v_color;
      void main(){
        gl_Position=u_matrix*vec4(a_pos,1.0);
        float hit=max(a_flag,1.0-step(0.2,abs(a_id-u_selected)));
        float gray=dot(a_color,vec3(.299,.587,.114));
        vec3 color=mix(a_color,mix(vec3(gray*.53+.23),u_highlight,hit),u_mode);
        float alpha=u_opacity*mix(1.0,mix(.29,1.0,hit),u_mode);
        v_color=vec4(color,alpha);
        gl_PointSize=clamp(u_scale/max(gl_Position.w,.1),1.1,6.0)+hit*u_mode*1.5;
        if(u_line>1.5)gl_PointSize=13.0;
        v_center=(gl_Position.xy/gl_Position.w*.5+.5)*u_resolution;
        v_radius=gl_PointSize*.5;
        gl_PointSize+=2.0;
      }`));
    gl.attachShader(this.program, shader(gl.FRAGMENT_SHADER, `
      precision highp float;
      varying mediump vec4 v_color;
      varying highp vec2 v_center;
      varying mediump float v_radius;
      uniform float u_line;
      void main(){
        float coverage=1.0;
        if(u_line<.5||u_line>1.5){
          // Use the projected center, not the quantized point sprite origin.
          float r=distance(gl_FragCoord.xy,v_center);
          coverage=1.0-smoothstep(v_radius-.65,v_radius+.65,r);
          if(coverage<=0.)discard;
        }
        gl_FragColor=vec4(v_color.rgb,v_color.a*coverage);
      }`));
    gl.linkProgram(this.program);
    if (!gl.getProgramParameter(this.program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(this.program));
    this.loc = {};
    ['matrix', 'resolution', 'opacity', 'selected', 'mode', 'scale', 'line', 'highlight'].forEach(n => this.loc[n] = gl.getUniformLocation(this.program, 'u_' + n));
    ['pos', 'color', 'id', 'flag'].forEach(n => this.loc[n] = gl.getAttribLocation(this.program, 'a_' + n));
    // The transparent canvas is composited over the page in premultiplied form.
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
    this.lineBuffer = gl.createBuffer();
    this.canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.active = false; });
    this.canvas.addEventListener('webglcontextrestored', () => { this.meshes.clear(); this.setupGL(); this.active = true; this.requestRender(); });
  }
  reset(render = true) { Object.assign(this.viewport,defaultView); Object.assign(this, this.defaults); this.target = [...this.defaults.target]; if (render) this.requestRender(); }
  bindInput() {
    bindViewport(this.canvas,this.viewport,{
      change:()=>this.requestRender(),
      rotate:(x,y)=>{
        this.yaw-=x*.005;
        this.pitch=clamp(this.pitch+y*.003,.12,1.48);
      }
    });
    this.canvas.addEventListener('keydown',e=>{
      if(e.defaultPrevented)return;
      const delta={ArrowLeft:[-.12,0],ArrowRight:[.12,0],ArrowUp:[0,.12],ArrowDown:[0,-.12]}[e.key];
      if(e.key==='Home'){e.preventDefault();this.reset();}
      if(!delta)return;
      e.preventDefault();
      this.yaw+=delta[0];
      this.pitch=clamp(this.pitch+delta[1],.12,1.48);
      this.requestRender();
    });
  }
  setLayers(layers) {
    // Recorded snapshots replace their geometry. Do not retain a GPU buffer per frame.
    if(this.defaults.streaming){
      for(const [data,mesh] of this.meshes){
        this.gl.deleteBuffer(mesh.buffer);
        this.gl.deleteBuffer(mesh.flags);
        this.meshes.delete(data);
      }
    }
    this.layers = layers;
    this.requestRender();
  }
  filter(ids) {
    this.queryIds = ids;
    for (const mesh of this.meshes.values()) mesh.flagDirty = true;
    this.requestRender();
  }
  requestRender() {
    if (this.dirty || !this.active) return;
    this.dirty = true; requestAnimationFrame(() => { this.dirty = false; if (this.active) this.render(); });
  }
  getMatrix(width, height) {
    const d = this.distance, c = Math.cos(this.pitch);
    const eye = [this.target[0] + d * c * Math.cos(this.yaw), this.target[1] + d * c * Math.sin(this.yaw), this.target[2] + d * Math.sin(this.pitch)];
    return cameraMatrix(eye, this.target, width / height,this.viewport);
  }
  render() {
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dpr = Math.min(2,Math.max(1.5,devicePixelRatio || 1));
    const w = Math.round(rect.width * dpr), h = Math.round(rect.height * dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    const matrix = this.getMatrix(w, h);
    this.overlay?.(matrix,w,h);
    if (!this.gl) { this.render2D(matrix, w, h); return; }
    const gl = this.gl; gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.program); gl.uniform2f(this.loc.resolution,w,h); gl.uniformMatrix4fv(this.loc.matrix, false, matrix); gl.uniform1f(this.loc.scale, h * this.viewport.zoom * (this.streaming ? .078 : .058));
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
    for (const layer of this.layers) {
      if (layer.alpha < .005) continue;
      let mesh = this.meshes.get(layer.data);
      if (!mesh) {
        mesh = { buffer: gl.createBuffer(), flags: gl.createBuffer(), flagDirty: true };
        gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buffer); gl.bufferData(gl.ARRAY_BUFFER, layer.data, gl.STATIC_DRAW);
        this.meshes.set(layer.data, mesh);
      }
      if (mesh.flagDirty) {
        const flags = new Float32Array(layer.data.length / 7);
        if (this.queryIds) for (let i = 0; i < flags.length; i++) flags[i] = this.queryIds.has(layer.data[i * 7 + 6]) ? 1 : 0;
        gl.bindBuffer(gl.ARRAY_BUFFER, mesh.flags); gl.bufferData(gl.ARRAY_BUFFER, flags, gl.STATIC_DRAW); mesh.flagDirty = false;
      }
      this.attributes(mesh.buffer, mesh.flags);
      gl.uniform3fv(this.loc.highlight, layer.highlight ?? neutral());
      gl.uniform1f(this.loc.opacity, layer.alpha ?? 1); gl.uniform1f(this.loc.selected, layer.selected ?? -999);
      gl.uniform1f(this.loc.mode, (layer.selected != null || this.queryIds) ? 1 : 0); gl.uniform1f(this.loc.line, 0);
      gl.depthMask((layer.alpha ?? 1) > .9);
      gl.drawArrays(gl.POINTS, 0, layer.data.length / 7);
      gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT);
    }
    gl.disable(gl.DEPTH_TEST);
    if (this.path.length > 1) this.drawLine(this.path, matrix, false);
    if (this.cursor) this.drawLine([this.cursor], matrix, true);
  }
  attributes(buffer, flags) {
    const gl = this.gl; gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    for (const [name, count, offset] of [['pos', 3, 0], ['color', 3, 12], ['id', 1, 24]]) {
      gl.enableVertexAttribArray(this.loc[name]); gl.vertexAttribPointer(this.loc[name], count, gl.FLOAT, false, 28, offset);
    }
    if (flags) { gl.bindBuffer(gl.ARRAY_BUFFER, flags); gl.enableVertexAttribArray(this.loc.flag); gl.vertexAttribPointer(this.loc.flag, 1, gl.FLOAT, false, 0, 0); }
    else { gl.disableVertexAttribArray(this.loc.flag); gl.vertexAttrib1f(this.loc.flag, 0); }
  }
  drawLine(points, matrix, cursor) {
    const gl = this.gl, data = new Float32Array(points.length * 7);
    points.forEach((p, i) => data.set([...p, ...neutral(), -999], i * 7));
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lineBuffer); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW); this.attributes(this.lineBuffer, null);
    gl.uniform1f(this.loc.opacity, cursor ? 1 : .8); gl.uniform1f(this.loc.mode, 0); gl.uniform1f(this.loc.selected, -1000); gl.uniform1f(this.loc.line, cursor ? 2 : 1);
    gl.drawArrays(cursor ? gl.POINTS : gl.LINE_STRIP, 0, points.length);
  }
  render2D(matrix, w, h) {
    const ctx = this.ctx; if (!ctx) return; ctx.clearRect(0, 0, w, h);
    const project = p => { const v = [p[0], p[1], p[2], 1], q = [0, 0, 0, 0]; for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) q[r] += matrix[c * 4 + r] * v[c]; return [(q[0] / q[3] + 1) * w / 2, (1 - q[1] / q[3]) * h / 2]; };
    for (const layer of this.layers) {
      const a = layer.data;
      for (let i = 0; i < a.length; i += 7) {
        const [x, y] = project(a.subarray(i, i + 3));
        const active = layer.selected != null || this.queryIds;
        const hit = a[i + 6] === layer.selected || this.queryIds?.has(a[i + 6]);
        ctx.globalAlpha = (layer.alpha ?? 1) * (active && !hit ? .2 : 1);
        ctx.fillStyle = hit ? `rgb(${(layer.highlight ?? neutral()).map(v => Math.round(v * 255)).join(',')})` : `rgb(${a[i + 3] * 255},${a[i + 4] * 255},${a[i + 5] * 255})`;
        const radius=Math.min(3,1.3*this.viewport.zoom);
        ctx.fillRect(x-radius, y-radius, 2*radius, 2*radius);
      }
    }
    ctx.globalAlpha = 1; ctx.strokeStyle = `rgb(${neutral().map(v=>v*255).join(',')})`; ctx.lineWidth = 2; ctx.beginPath(); this.path.forEach((p, i) => { const q = project(p); i ? ctx.lineTo(...q) : ctx.moveTo(...q); }); ctx.stroke();
    if (this.cursor) { const q = project(this.cursor); ctx.fillStyle = ctx.strokeStyle; ctx.beginPath(); ctx.arc(...q, 6, 0, Math.PI * 2); ctx.fill(); }
  }
}

initOnline(PointScene);
