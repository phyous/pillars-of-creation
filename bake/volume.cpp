// Offline model, in Hubble image coordinates on a 960-pixel wide frame.
// Each voxel stores compressed emissivities and extinction, not surface colour.
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <vector>
#include <random>
using namespace std;
constexpr float span=960, centerX=452, centerY=467;
int N;
float grid;
struct V {
    float x,y,z;
    V operator+(V b)const{return {x+b.x,y+b.y,z+b.z};}
    V operator-(V b)const{return {x-b.x,y-b.y,z-b.z};}
    V operator*(float b)const{return {x*b,y*b,z*b};}
    V operator*(V b)const{return {x*b.x,y*b.y,z*b.z};}
    float dot(V b)const{return x*b.x+y*b.y+z*b.z;}
    float square()const{return dot(*this);}
};
float sat(float t){return clamp(t,0.f,1.f);}
float curve(float t){return t*t*(3-2*t);}
float sm(float a,float b,float t){return curve(sat((t-a)/(b-a)));}
float mix(float a,float b,float t){return a+(b-a)*t;}
inline int ix(int x,int y,int z){return (z*N+y)*N+x;}
inline float sq(float x){return x*x;}
inline float bell(float x){return expf(-x*x);}
inline V world(int x,int y,int z){
    return V{centerX,centerY,0}+V{x+.5f-N*.5f,N*.5f-y-.5f,z+.5f-N*.5f}*grid;
}
inline V voxel(V p){return V{p.x-centerX,centerY-p.y,p.z}*(1/grid)+V{1,1,1}*(N*.5f-.5f);}
float sample(const float *f,V a){
    int i=floorf(a.x),j=floorf(a.y),k=floorf(a.z);
    if(i<0||j<0||k<0||i>=N-1||j>=N-1||k>=N-1) return 300.f;
    float x=a.x-i, y=a.y-j, z=a.z-k;
    f+=ix(i,j,k);
    auto row=[&](int u){return mix(f[u],f[u+1],x);};
    return mix(mix(row(0),row(N),y),mix(row(N*N),row(N*N+N),y),z);
}
float noiseGrid[64*64*64];
float noise(V a){
    int i=floorf(a.x),j=floorf(a.y),k=floorf(a.z);
    float x=curve(a.x-i),y=curve(a.y-j),z=curve(a.z-k);
    auto row=[&](int u,int v){
        int b=((u&63)<<6)+((v&63)<<12);
        return mix(noiseGrid[b+(i&63)],noiseGrid[b+((i+1)&63)],x);
    };
    return mix(mix(row(j,k),row(j+1,k),y),mix(row(j,k+1),row(j+1,k+1),y),z);
}
float fbm(V a,int oct){
    float r=0,b=1;
    for(int i=0;i<oct;i++){
        r+=b*noise(a);
        a=V{.8f*a.y+.6f*a.z, -.6f*a.y+.8f*a.z, a.x}*2.08f+V{3.1f,1.7f,-7.5f};
        b*=.57f;
    }
    return r;
}
V flow(V p,int oct){return {fbm(p,oct),fbm(p+V{2,12,19},oct),fbm(p+V{-19,15,8},oct)};}
float blob(V p,V o,V radii){
    V d=p-o;return expf(-sq(d.x/radii.x)-sq(d.y/radii.y)-sq(d.z/radii.z));
}
// Binary STL. Rasterize intersections in each depth column, then fill by parity.
struct Hit {float near=-1e5f,far=1e5f;};
void shape(vector<uint8_t>& inside,int id){
    const char* names[]={"1A","1B","2","3"};
    const float centers[]={16,-2.5f,-22,-54};
    char path[80];snprintf(path,sizeof(path),"geometry/%s.stl",names[id]);
    FILE *fp=fopen(path,"rb");if(!fp){perror(path);exit(1);}
    fseek(fp,80,0);uint32_t count; if(!fread(&count,4,1,fp))exit(1);
    vector<uint8_t> crossings(N*N*N);
    vector<Hit> bounds(N*N);
    const float mid=centers[id];
    auto map=[&](V p){
        // Keep the individual depths while fitting the gaps into the viewing cube.
        return voxel({456.f+p.x*12.6375f,691.5f-p.z*12.6375f,-(mid+16)*6.15f-(p.y-mid)*11.4f});
    };
    for(unsigned t=0;t<count;t++){
        V tri[4];if(fread(tri,12,4,fp)!=4)exit(1); fseek(fp,2,SEEK_CUR);
        V a=map(tri[1]),b=map(tri[2]),c=map(tri[3]);
        V d=b-a,e=c-a;float det=d.x*e.y-e.x*d.y;
        if(fabsf(det)<1.e-8f) continue;
        for(int y=max(0,int(ceilf(min({a.y,b.y,c.y}))));y<=min((float)N-1,max({a.y,b.y,c.y}));y++)
        for(int x=max(0,int(ceilf(min({a.x,b.x,c.x}))));x<=min((float)N-1,max({a.x,b.x,c.x}));x++){
            float u=((x-a.x)*e.y-(y-a.y)*e.x)/det, v=((y-a.y)*d.x-(x-a.x)*d.y)/det;
            if(u<0||v<0||u+v>1) continue;
            float z=a.z+u*d.z+v*e.z;
            Hit &h=bounds[y*N+x];h.near=max(h.near,z);h.far=min(h.far,z);
            crossings[ix(x,y,clamp((int)ceilf(z),0,N-1))]^=1;
        }
    }
    fclose(fp);
    for(int y=0;y<N;y++)for(int x=0;x<N;x++){
        Hit h=bounds[y*N+x]; if(h.near<h.far)continue;
        // The printable rightmost pillar is a thin sheet. Give it a rounded
        // cross-section following the changing depth of its spine.
        if(id==3){
            float r=42/grid;
            for(int j=-ceilf(r);j<=r;j++)for(int i=-ceilf(r);i<=r;i++){
                Hit g=bounds[(y+j)*N+x+i];
                if(g.far>g.near)r=min(r,sqrtf(i*i+j*j));
            }
            float R=sqrtf(max(0.f,r*(48/grid-r*.67f)));
            float mid=(h.near+h.far)*.5f;
            for(int z=0;z<N;z++) if(fabsf(z-mid)<R)inside[ix(x,y,z)]=1;
        } else {
            int b=0;
            for(int z=0;z<N&&z<=h.near;z++){
                b^=crossings[ix(x,y,z)];inside[ix(x,y,z)]|=b;
            }
        }
    }
}
void distanceField(vector<float>& field){
    vector<uint8_t> inside(N*N*N);
    for(int i=0;i<4;i++) shape(inside,i);
    // Two-pass chamfer signed distance. The sub-voxel zero is midway between samples.
    vector<pair<int,float>> stencil;
    for(int z=-1;z<=0;z++)for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
        int t=ix(x,y,z);if(t<0)stencil.push_back({t,grid*sqrtf(x*x+y*y+z*z)});
    }
    fill(field.begin(),field.end(),500.f);
    for(int s:{1,-1}){
        for(int k=1;k<N-1;k++)for(int j=1;j<N-1;j++)for(int i=1;i<N-1;i++){
            int o=(s==1)?ix(i,j,k):ix(N-1-i,N-1-j,N-1-k);
            float v=field[o];
            for(auto [step,length]:stencil){
                int n=o+s*step;
                v=min(v,inside[n]!=inside[o]?length*.5f:field[n]+length);
            }
            field[o]=v;
        }
    }
    for(size_t q=0;q<field.size();q++) if(inside[q])field[q]*=-1;
}
struct Cell {float d=500, dust=0, curl=0, fine=0;};
struct Pixel {uint8_t r,g,b,a;};
uint8_t encode(float v){return (uint8_t)(127*sqrtf(sat(v))+.5f)*2;}
int main(int argc,char** argv){
    N=argc>1?atoi(argv[1]):320;
    if(N<96||N>768)return 1;
    grid=span/N;
    mt19937 gen(14616);
    for(auto &v:noiseGrid)v=2.f*(gen()/4294967296.f)-1.f;
    vector<float> field(N*N*N);
    distanceField(field);
    vector<Cell> cells(field.size());
    vector<Pixel> pixels(field.size());
    fprintf(stderr,"Displacing %d^3 samples\n",N);
    #pragma omp parallel for schedule(dynamic,2)
    for(int z=0;z<N;z++)for(int y=0;y<N;y++)for(int x=0;x<N;x++){
        V p=world(x,y,z);
        int i=ix(x,y,z);float d=field[i];
        if(d>245)continue;
        float root=sm(335,800,p.y);
        V a=p*V{.021f,.012f,.021f};
        V w=flow(a,4);
        V q=p+w*(5+14*root+31*sm(570,850,p.y)+sm(0,160,d)*42)+flow(p*.071f,3)*(2.7f+root*4);
        float rough=fbm(q*V{.013f,.009f,.013f},4);
        float fine=fbm(q*.051f+V{3,-2,6},3);
        float sd=sample(field.data(),voxel(q));
        sd+=fine*(1.7f+root*3)+rough*(2+root*7);
        float fade=sm(889,582,p.y+rough*53+w.y*45);
        float fil=sm(6,-8,sd)*expf(.56f*rough+.44f*fine);
        float mist=bell(max(0.f,sd)/36)*expf(rough+fine)*.013f;
        cells[i]={sd,(fil+mist)*fade,rough,fine};
    }
    fprintf(stderr,"Integrating UV illumination\n");
    #pragma omp parallel for schedule(dynamic,2)
    for(int z=0;z<N;z++)for(int y=0;y<N;y++)for(int x=0;x<N;x++){
        V p=world(x,y,z);int i=ix(x,y,z);
        float edge=sm(458,342,max({fabsf(p.x-centerX),fabsf(p.y-centerY),fabsf(p.z)}));
        if(edge<=0)continue;
        auto [d,rho,c,f]=cells[i];
        // Approximate direct flux from the OB association above the tips.
        float tau=0;
        if(d<125){
            for(int j=1;j<160/grid&&j+y<N-1;j++){
                int xx=x+int(.34f*j), zz=z-int(.69f*j);
                if(xx>=N||zz>=N||zz<0)break;
                tau+=cells[ix(xx,y+j,zz)].dust*grid;
                if(tau>100)break;
            }
        }
        float uv=.014f+.986f*expf(-.125f*tau);
        float h=sm(810,130,p.y);
        V w=flow(p*V{.009f,.006f,.009f},5);
        V q=p+w*76;
        float n=fbm(q*.015f,4);
        float veins=expf(1.28f*n+1.1f*w.x+.41f*w.z);
        float clumps=.12f+.88f*sm(-.87f,.87f,fbm(p*.0053f,3)+w.y*.5f);
        veins*=clumps;
        float sweep=fbm((p+w*32)*V{.018f,.026f,.012f},4);
        float fade=sm(880,586,p.y+52*w.y+35*c);
        float rim=bell((d-1.f)/2.35f);
        float skin=bell((d-2)/9.f);
        float turbulence=expf(.8f*c+.59f*f);
        float light=uv*(.28f+.44f*h)*fade*turbulence;
        float hot=light*(rim*1.92f+.024f*skin);
        float amber=(.019f+.27f*uv)*rho+light*(.36f*skin+.18f*rim)+skin*.027f*turbulence;
        float ion=light*(.189f*bell((d-12)/16)+.046f*bell((d-25)/60))*expf(sweep*.6f);
        // A common bed of gas, and a blue emission region wrapping the far side.
        float beds=blob(q,{421,650,-47},{224,100,233})+.54f*blob(q,{583,651,190},{108,93,148})+.52f*blob(q,{313,520,-127},{124,234,133});
        float sky=blob(q,{391,315,-212},{246,178,116})+.81f*blob(q,{521,384,-60},{165,153,185})+.61f*blob(q,{642,458,158},{108,115,154});
        float mist=beds*veins;
        float fold=bell((sweep+.0021f*(p.y-640))/.21f);
        mist*=.48f+.58f*fold+1.24f*sm(0.f,1.5f,w.y);
        sky*=.2f+.8f*sm(.73f,-.08f,w.y);
        sky+=.52f*blob(q,{425,326,-252},{205,180,99});
        amber+=mist*.057f;
        hot+=mist*.012f*max(0.f,n+.7f*fold);
        ion+=sky*veins*.033f;
        // Coherent folds of dust below the short column, with broken hot edges.
        float base=blob(q,{590,620,216},{64,106,68})+.45f*blob(q,{405,694,-107},{142,81,132});
        float shards=bell((w.x+.66f*w.y-.003f*(p.y-598))/.112f);
        float filaments=base*expf(.87f*n+.53f*sweep);
        amber+=filaments*(.032f+.069f*shards);
        hot+=filaments*.016f*shards;
        float absorb=filaments*(.148f+.23f*shards)+rho*1.88f+.089f*mist+.006f*sky*veins;
        pixels[i]={encode(amber*edge/1.5f),encode(hot*edge/2.f),encode(ion*edge/.42f),encode(absorb*edge/3.f)};
    }
    fwrite(pixels.data(),sizeof(Pixel),pixels.size(),stdout);
}
