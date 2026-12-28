// Beer-Lambert integration in model space. The four channels contain
// square-root coded warm dust, ionization fronts, cold gas, and opacity.
export const quad = `#version 300 es
out vec2 uv;
void main(){
    uv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
    gl_Position = vec4(uv*2.-1.,0.,1.);
}`;

const camera = `
precision highp float;
precision highp sampler3D;
uniform sampler3D field;
uniform mat3 basis;
uniform float span;
uniform vec2 shift;
uniform vec2 screen;
`;

export const march = `#version 300 es
`+camera+`
uniform sampler3D grain;
uniform float count;
uniform float seed;
uniform float exposure;
uniform float depth;
in vec2 uv;
out vec4 outCol;

float rand(vec2 p){
    vec3 v=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
    v+=dot(v,v.yzx+33.33);
    return fract((v.x+v.y)*v.z);
}
vec3 develop(vec3 light){
    // Three dye layers. Density falls with exposure, with a different
    // toe and spectral leakage in each layer of the virtual print.
    vec3 c=max(vec3(.000001), light*exposure);
    vec3 cmy=log(1.+vec3(.42,.44,.45)/c);
    cmy=mat3(.98,.025,.018, .013,.969,.02, .016,.014,.965)*cmy;
    return exp(-cmy*vec3(.68,.705,.725));
}
void main(){
    vec2 xy=((uv-.5)*screen-shift)/span;
    vec3 origin=basis*vec3(xy,0.);
    vec3 ray=-basis[2];
    vec3 inv=1./(ray+vec3(1.e-7));
    vec3 a=(-1.-origin)*inv, b=(1.-origin)*inv;
    vec3 lo=min(a,b),hi=max(a,b);
    float near=max(max(lo.x,lo.y),lo.z), far=min(min(hi.x,hi.y),hi.z);
    if(near>=far){outCol=vec4(0.,0.,0.,1.);return;}
    float stepSize=2./count;
    float dx=480.*stepSize;
    float jitter=fract(rand(gl_FragCoord.xy)+seed);
    vec3 coord=.5+.5*(origin+ray*(near+stepSize*jitter));
    vec3 delta=.5*stepSize*ray;
    int steps=int(ceil((far-near)/stepSize-jitter));
    float trans=1.;
    vec3 light=vec3(0.);
    for(int i=0;i<1024;i++){
        if(i>=steps || trans<.003) break;
        vec4 f=textureLod(field,coord,0.);
        if(max(max(f.x,f.y),max(f.z,f.w))>.014){
            // Fine turbulent structure is anchored in 3D, even at high zoom.
            vec3 ofs=textureLod(grain,coord*1.63,0.).rgb-.5;
            vec3 sub=textureLod(grain,coord*4.92+.03*ofs,0.).rgb-.5;
            vec4 s=textureLod(field,coord+(.0046*ofs+.0023*sub),0.);
            float eddies=exp2(1.49*ofs.x+1.05*sub.y);
            vec4 v=s*s*eddies;
            float od=v.w*(3.*.072)*dx*depth;
            float weight=trans*dx/(1.+.5*od);
            light+=weight*v.xyz;
            trans*=exp(-od);
        }
        coord+=delta;
    }
    vec3 amber=vec3(1.,.245,.087), rim=vec3(1.,.715,.255), oxygen=vec3(.149,.625,1.);
    float blend=smoothstep(-.53,.36,origin.y);
    oxygen=mix(vec3(.47,.29,.69),oxygen,blend);
    vec3 rgb=amber*light.x*.062+rim*light.y*.136+oxygen*light.z*.021;
    outCol=vec4(develop(rgb),trans);
}`;

export const starsVert = `#version 300 es
`+camera+`
layout(location=0) in vec3 position;
layout(location=1) in vec4 colorFlux;
uniform float size;
uniform float opacity;
uniform float depth;
out vec3 tint;
out float magnitude;
out float spread;
void main(){
    vec3 v=position*basis;
    gl_Position=vec4(2.*(v.xy*span+shift)/screen,0.,1.);
    float flux=colorFlux.a;
    float absorbed=0.;
    vec3 stepV=basis[2]*.021;
    vec3 c=.5+.5*position+stepV*.36;
    for(int j=0;j<66;j++){
        if(any(greaterThan(abs(c-.5),vec3(.5))))break;
        float r=textureLod(field,c,0.).w;
        absorbed+=r*r;
        c+=stepV;
    }
    float T=exp(-absorbed*4.35*depth);
    spread=1.+pow(flux,3.)*9.;
    magnitude=flux;
    tint=opacity*T*colorFlux.rgb;
    gl_PointSize=clamp((9.+flux*10.+pow(flux,3.)*72.)*size,3.,480.);
}`;

export const starsFrag = `#version 300 es
precision highp float;
in vec3 tint;
in float magnitude;
in float spread;
out vec4 outCol;
void main(){
    vec2 p=(gl_PointCoord-.5)*2.;
    float r=length(p);
    if(r>1.)discard;
    float f=magnitude;
    float s=r*(5.+6.*f+15.*f*f*f);
    float g=exp(-s*s*1.7);
    float halo=exp(-s*.87)+.26*exp(-s*.33);
    vec2 axis=abs(mat2(.876,.482,-.482,.876)*p);
    float spike=exp(-min(axis.x,axis.y)*(36.+73.*f*f))*exp(-r*4.2);
    float strength=.07+f*f*2.92;
    vec3 rgb=mix(tint,vec3(max(tint.x,max(tint.y,tint.z))),g*.92);
    rgb=rgb*strength*(g*1.84+.45*halo+smoothstep(.41,.95,f)*spike*.8);
    rgb+=tint*.36*f*f*exp(-r*4.7);
    outCol=vec4(rgb*(1.-smoothstep(.69,1.,r)),0.);
}`;

// The renderer reuses the volume image at native display resolution. A mild
// unsharp mask resolves filaments while a wider soft pass mimics halation.
export const finish = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D scene;
uniform vec2 pixel;
out vec4 outCol;
vec3 blur(float r){
    vec2 p=pixel*r;
    return .25*(texture(scene,uv+p).rgb+texture(scene,uv-p).rgb+
       texture(scene,uv+p*vec2(1,-1)).rgb+texture(scene,uv+p*vec2(-1,1)).rgb);
}
void main(){
    vec3 c=texture(scene,uv).rgb;
    vec3 d=blur(1.25);
    vec3 b=blur(4.);
    vec3 f=max(vec3(0),c+.54*(c-d)+.21*(d-b));
    f+=b*b*.062;
    outCol=vec4(smoothstep(vec3(-.008),vec3(1.05),f)*.45+.55*f,1.);
}`;
