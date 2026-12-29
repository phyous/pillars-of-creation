import {quad,march,finish,starsVert,starsFrag} from './shaders.js';

function rng(seed) {
  return () => {
    seed = Math.imul(1664525, seed) + 1013904223 | 0;
    return (seed >>> 0) / 4294967296;
  };
}
function camera(yaw, pitch) {
  const a=Math.sin(yaw), b=Math.cos(yaw), c=Math.sin(pitch), d=Math.cos(pitch);
  return new Float32Array([b,0,-a, -a*c,d,-b*c, a*d,c,b*d]);
}

function catalog(data){
  const rnd=rng(6611), stars=[];
  for(let i=0;i<data.length;i+=6){
    let [x,y,f,r,g,b]=data.subarray(i,i+6);
    const z=(rnd()-.5)*1.88;
    if (y>.89) y=.89+(y-.89)*.48;
    if (x>.9) x=.9+(x-.9)*.62;
    const blue=rnd()>.55;
    const cool=blue ? [.53,.76,1.0] : [1.,.75,.51];
    const factor=f>.82?.23:.68;
    const color=[r,g,b].map((v,j)=>Math.pow(v*(1-factor)+cool[j]*factor,2.1));
    stars.push((x*960-452)/480,(467-y*1001.2)/480,z,...color.map(c=>c/Math.max(...color)),f);
  }
  // A second, much fainter layer fills the line of sight between detections.
  for(let k=0;k<3800;k++){
    const x=rnd()*1.96-.98, y=rnd()*1.96-.98, z=rnd()*1.96-.98;
    if(x*x+y*y+z*z>1.5+rnd()*.75)continue;
    stars.push(x,y,z,.73+rnd()*.27,.77+rnd()*.23,1.,.045+.35*Math.pow(rnd(),3.5));
  }
  return new Float32Array(stars);
}

export async function loadVolume(n) {
  const res=await fetch('field-'+n+'.gz');
  if(!res.ok)throw Error('Cannot load the gas volume');
  // Static hosts may deliver the gzip bytes or label them as HTTP content
  // encoding, in which case the browser has already decompressed the body.
  const file=await res.blob(), expected=4*n**3;
  const raw=file.size===expected ? await file.arrayBuffer()
    : await new Response(file.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  if(raw.byteLength!==expected)throw Error('Incomplete volume');
  return new Uint8Array(raw);
}

export class Renderer{
  constructor(canvas,stars){
    this.canvas=canvas;
    const gl=this.gl=canvas.getContext('webgl2',{alpha:false,antialias:false,depth:false,preserveDrawingBuffer:true});
    if(!gl)throw Error('WebGL 2 is unavailable');
    function program(vs,fs){
      const p=gl.createProgram();
      for(const [type,code] of [[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]]){
        const s=gl.createShader(type);
        gl.shaderSource(s,code);gl.compileShader(s);gl.attachShader(p,s);
        if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));
        gl.deleteShader(s);
      }
      gl.linkProgram(p);
      if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));
      const u={id:p};
      for(let i=0;i<gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);i++){
        const {name}=gl.getActiveUniform(p,i);
        u[name]=gl.getUniformLocation(p,name);
      }
      return u;
    }
    this.volume=program(quad,march);
    this.display=program(quad,finish);
    this.points=program(starsVert,starsFrag);
    this.target=gl.createFramebuffer();
    this.color=gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D,this.color);
    for(const key of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,key,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    gl.bindFramebuffer(gl.FRAMEBUFFER,this.target);
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,this.color,0);
    this.float=!!gl.getExtension('EXT_color_buffer_float');
    const rnd=rng(167), data=new Uint8Array(64**3*4);
    for(let i=0;i<data.length;i++)data[i]=rnd()*256;
    this.noise=this.tex3d(data,64,1,true);
    const list=catalog(stars);
    this.total=list.length/7;
    this.vao=gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER,list,gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0,3,gl.FLOAT,false,28,0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1,4,gl.FLOAT,false,28,12);
    gl.bindVertexArray(null);
  }
  tex3d(data,n,unit,tile){
    const gl=this.gl;
    const tex=gl.createTexture();
    gl.activeTexture(gl.TEXTURE0+unit);
    gl.bindTexture(gl.TEXTURE_3D,tex);
    gl.texParameteri(gl.TEXTURE_3D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    if(!tile)for(const k of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T,gl.TEXTURE_WRAP_R])
      gl.texParameteri(gl.TEXTURE_3D,k,gl.CLAMP_TO_EDGE);
    gl.texImage3D(gl.TEXTURE_3D,0,gl.RGBA8,n,n,n,0,gl.RGBA,gl.UNSIGNED_BYTE,data);
    if(gl.getError()!==gl.NO_ERROR)throw Error('Unable to allocate 3D texture');
    return tex;
  }
  setField(data,n){
    const tex=this.tex3d(data,n,0,false);
    if(this.tex)this.gl.deleteTexture(this.tex);
    this.tex=tex;this.n=n;
  }
  draw(s){
    const gl=this.gl;
    const {width:w,height:h}=this.canvas;
    const m=camera(s.yaw,s.pitch);
    const span=s.span;
    const a=Math.max(1,Math.round(w*s.scale)),b=Math.max(1,Math.round(h*s.scale));
    if(a!==this.w||b!==this.h){
      this.w=a; this.h=b;
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D,this.color);
      gl.texImage2D(gl.TEXTURE_2D,0,this.float?gl.RGBA16F:gl.RGBA8,a,b,0,gl.RGBA,this.float?gl.HALF_FLOAT:gl.UNSIGNED_BYTE,null);
    }
    function set(u){
      gl.useProgram(u.id);
      gl.uniformMatrix3fv(u.basis,false,m);
      gl.uniform2f(u.shift,s.x,-s.y);
      gl.uniform2f(u.screen,w,h);
      gl.uniform1f(u.span,span);
      gl.uniform1i(u.field,0);
      gl.uniform1f(u.depth,s.depth);
    }
    const v=this.volume;
    gl.bindFramebuffer(gl.FRAMEBUFFER,this.target);
    gl.viewport(0,0,a,b); set(v);
    gl.uniform1i(v.grain,1);
    gl.uniform1f(v.count,s.samples);
    gl.uniform1f(v.seed,s.seed||0);
    gl.uniform1f(v.exposure,s.exposure);
    gl.drawArrays(gl.TRIANGLES,0,3);
    const d=this.display;
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    gl.viewport(0,0,w,h);
    gl.useProgram(d.id);gl.uniform1i(d.scene,2);
    gl.uniform2f(d.pixel,1/a,1/b);
    gl.drawArrays(gl.TRIANGLES,0,3);
    if(s.stars>0){
      const p=this.points;
      set(p);
      gl.uniform1f(p.size,Math.max(.68,Math.pow(Math.min(w,h)/940,.85)*Math.pow(s.zoom,.45)));
      gl.uniform1f(p.opacity,s.stars);
      gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE);
      gl.bindVertexArray(this.vao);
      gl.drawArrays(gl.POINTS,0,this.total);
      gl.bindVertexArray(null); gl.disable(gl.BLEND);
    }
    return m;
  }
}
