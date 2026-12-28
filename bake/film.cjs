// With serve.py running on loopback, render exactly 20 seconds at 60 fps.
// Capturing by frame number decouples the orbit from GPU throughput.
const {chromium}=require('playwright');
const fs=require('node:fs');
const {execFileSync}=require('node:child_process');

(async()=>{
  const size=2160, fps=60, count=fps*20, raw='work/orbit.h264';
  const b=await chromium.launch({channel:'chrome',args:['--enable-gpu','--disable-renderer-backgrounding']});
  try{
    const p=await b.newPage();
    p.on('console',m=>console.log(m.text()));
    const path='http://127.0.0.1:'+(process.env.PORT||8861)+'/';
    await p.route(path,route=>route.fulfill({contentType:'text/html',body:'<!doctype html><link rel="icon" href="data:,">'}));
    await p.goto(path);
    fs.writeFileSync(raw,'');
    await p.exposeFunction('chunk',b=>fs.appendFileSync(raw,Buffer.from(b,'base64')));
    await p.exposeFunction('image',b=>fs.writeFileSync('work/front.png',Buffer.from(b,'base64')));
    await p.evaluate(async ({size,count,fps})=>{
      const {Renderer,loadVolume}=await import('./renderer.js');
      const {drawFrame,pose,framing,angle0}=await import('./orbit.js');
      function square(){
        const c=document.createElement('canvas');
        c.width=c.height=size;
        return c;
      }
      const c=square();
      const r=new Renderer(c,new Float32Array(await (await fetch('stars.bin')).arrayBuffer()));
      r.setField(await loadVolume(448),448);
      const output=square(),ctx=output.getContext('2d',{alpha:false});
      const axis=square().getContext('2d');
      const cfg={codec:'avc1.640034',width:size,height:size,framerate:fps,
        bitrate:41000000,latencyMode:'realtime',avc:{format:'annexb'}};
      if(!(await VideoEncoder.isConfigSupported(cfg)).supported)throw Error('No H.264 level 5.2 encoder');
      let failure,stream=Promise.resolve(),encoded=0;
      const encoder=new VideoEncoder({
        output(pkt){
          const buf=new Uint8Array(pkt.byteLength);
          pkt.copyTo(buf);
          let str='';
          for(let j=0;j<buf.length;j+=24576)str+=String.fromCharCode(...buf.subarray(j,j+24576));
          const content=btoa(str);
          stream=stream.then(()=>window.chunk(content));
          encoded++;
        },
        error(e){ failure=e; }
      });
      encoder.configure(cfg);
      for(let i=0;i<count;i++){
        if(failure)throw failure;
        const s=pose(angle0-Math.PI*2*i/count);
        s.span=framing(size,size,s);
        s.samples=612;
        const m=r.draw(s);
        drawFrame(axis,s,m,size/965);
        ctx.drawImage(c,0,0);ctx.drawImage(axis.canvas,0,0);
        if(!i)await window.image(output.toDataURL().split(',')[1]);
        const frame=new VideoFrame(output,{timestamp:Math.round(i*1e6/fps),duration:Math.round(1e6/fps)});
        encoder.encode(frame,{keyFrame:i%(fps*2)===0});frame.close();
        if(i%120===0)console.log(i+' / '+count);
        while(encoder.encodeQueueSize>4&&!failure)await new Promise(done=>setTimeout(done,2));
      }
      await encoder.flush(); await stream; encoder.close();
      if(failure||encoded!==count)throw failure||Error('Frame count mismatch, got '+encoded);
    },{size,fps,count});
    execFileSync('ffmpeg',['-loglevel','error','-y','-r',String(fps),'-i',raw,'-an','-c:v','copy',
      '-movflags','+faststart','-metadata','title=Pillars of Creation | Messier 16','public/pillars.mp4']);
    execFileSync('ffmpeg',['-loglevel','error','-y','-i','public/pillars.mp4','-vf','scale=1080:1080:flags=lanczos',
      '-c:v','libx264','-preset','medium','-crf','21','-maxrate','4400k','-bufsize','8000k','-pix_fmt','yuv420p',
      '-movflags','+faststart','-an','public/pillars-1080.mp4']);
    execFileSync('cwebp',['-quiet','-q','94','-resize','1440','0','work/front.png','-o','public/poster.webp']);
  }finally{await b.close()}
})()
