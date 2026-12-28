// The same camera path drives the viewer and the seamless film.
export const angle0=-.29;
export function elevation(yaw){
  return .37*Math.sin(2*yaw+.025)+.105*Math.sin(yaw+.6);
}

export function pose(yaw=angle0) {
  return {yaw,pitch:elevation(yaw),x:0,y:0,zoom:1,depth:1,exposure:1.02,
          stars:1.05,box:true,scale:1,samples:380};
}

// Leave room for the projected silhouette. The extent varies smoothly
// through axis-aligned views to avoid a zoom hiccup at the poles.
export function framing(w,h,s) {
  const a=s.yaw, b=s.pitch;
  const abs=x=>Math.sqrt(x*x+.003);
  const rx=abs(Math.sin(a))+abs(Math.cos(a));
  const ry=abs(Math.cos(b))+abs(Math.sin(b))*rx;
  const extent = (x,y) => .5*(x+y+Math.hypot(x-y,.08*Math.min(x,y)));
  return s.zoom / extent(extent(rx,1.28)/(.461*w),extent(ry,1.26)/(.46*h));
}

export function drawFrame(ctx,s,m,unit){
  const w=ctx.canvas.width,h=ctx.canvas.height;
  ctx.clearRect(0,0,w,h);
  if(!s.box)return;
  const cx=w*.5+s.x,cy=h*.5+s.y;
  const points=[];
  for(let i=0;i<8;i++){
    const p=[(i&1)?1:-1,(i&2)?1:-1,(i&4)?1:-1];
    const dot=j=>p[0]*m[j]+p[1]*m[j+1]+p[2]*m[j+2];
    points.push({i,x:cx+dot(0)*s.span,y:cy-dot(3)*s.span,z:dot(6),p});
  }
  ctx.save();
  ctx.textAlign='center'; ctx.textBaseline='middle';
  ctx.font=(unit*9.5)+'px ui-monospace,Menlo,Consolas,monospace';
  ctx.lineCap='round';
  const text=(str,x,y,alpha)=>{
    ctx.fillStyle='rgba(220,229,241,'+alpha+')';
    ctx.fillText(str,x,y);
  };
  function line(x,y,u,v,width,alpha){
    ctx.strokeStyle='rgba(210,223,238,'+alpha+')';
    ctx.lineWidth=width*unit;
    ctx.beginPath(); ctx.moveTo(x,y);ctx.lineTo(u,v);ctx.stroke();
  }
  for(let p of points){
    let corner=false;
    for(let j=0;j<3;j++){
      const q=points[p.i^(1<<j)];
      const dx=q.x-p.x,dy=q.y-p.y;
      const len=Math.hypot(dx,dy);
      if(len<.02)continue;
      // An edge is on the silhouette when its adjacent normals disagree.
      const visible=[0,1,2].filter(i=>i!==j).map(i=>p.p[i]*(m[i+6]||1e-8)>0);
      const outer=visible[0]!==visible[1];
      const dxu=dx/len,dyu=dy/len;
      const intensity=Math.min(1,len/(unit*36));
      if(outer){
        corner=true;
        let notch=Math.min(10*unit,len*.14);
        line(p.x,p.y,p.x+dxu*notch,p.y+dyu*notch,.93,.78*intensity);
      }
      if(p.i>q.i)continue;
      if(!outer) {
        // Only the tips of receding edges are engraved.
        for(const [r,f] of [[p,1],[q,-1]]){
          const signs=r.p.map((val,i)=>val*(m[i+6]||1e-8)>0);
          if(signs.every(Boolean)||!signs.some(Boolean))continue;
          const n=Math.min(7*unit,len*.15);
          line(r.x,r.y,r.x+f*dxu*n,r.y+f*dyu*n,.8,(visible[0]?.34:.12)*intensity);
        }
        continue;
      }
      line(p.x,p.y,q.x,q.y,.65,.36*intensity);
      const side=((p.x-cx)*dyu-(p.y-cy)*dxu)>0?1:-1;
      const nx=side*dyu*unit,ny=-side*dxu*unit;
      if(len>unit*35)for(let k=1;k<8;k++){
        const x=p.x+k*dx/8,y=p.y+k*dy/8, tick=k===4?5:k%2===0?3:1.6;
        line(x,y,x+nx*tick,y+ny*tick,.72,k===4?.69:.38);
        if(k===4&&len>unit*75)text('XYZ'[j],x+nx*13,y+ny*13,.76);
      }
    }
    if(corner) {
      let dx=p.x-cx,dy=p.y-cy;
      const dist=Math.max(1,Math.hypot(dx,dy));
      const alpha=Math.min(1,Math.min(...points.filter(q=>q!==p).map(q=>Math.hypot(q.x-p.x,q.y-p.y)))/(unit*43));
      text(p.z>0?'+1':'−1',p.x+dx*unit*15/dist,p.y+dy*unit*15/dist,.67*alpha);
    }
  }
  ctx.restore();
}
