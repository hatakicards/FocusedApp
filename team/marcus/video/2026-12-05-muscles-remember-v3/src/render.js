const { chromium } = require('playwright');
const { spawn } = require('child_process');
const [,, mode, out] = process.argv;
(async()=>{
  const b = await chromium.launch({args:['--allow-file-access-from-files']});
  const p = await b.newPage({viewport:{width:1080,height:1920}});
  p.on('console',m=>console.log('console',m.text())); p.on('pageerror',e=>console.log('ERR',e.message));
  await p.goto('file://'+__dirname+'/scene.html'); await p.evaluate(async()=>{for(const f of ['900 100px IDB','800 30px IB','600 30px IB','700 30px IB'])await document.fonts.load(f);});
  await p.waitForFunction(()=>document.getElementById('logo').complete);
  if(mode==='stills'){
    for(const t of [0.5,1.5,2.8,4.0,6.5,8.0,10.8,13.5,15.3,16.5,19,22]){
      const d=await p.evaluate(t=>{draw(t);return document.getElementById('c').toDataURL('image/jpeg',.8)},t);
      require('fs').writeFileSync(`still_${t}.jpg`,Buffer.from(d.split(',')[1],'base64'));
    } await b.close(); return;
  }
  const fps=30, dur=23.0, n=Math.round(fps*dur);
  const ff=spawn('ffmpeg',['-y','-loglevel','error','-f','image2pipe','-framerate',fps,'-c:v','mjpeg','-i','-','-i','voice.wav','-filter_complex','[1:a]apad=whole_dur=23[a]','-map','0:v','-map','[a]','-c:v','libx264','-pix_fmt','yuv420p','-crf','18','-preset','medium','-c:a','aac','-b:a','192k','-t','23',out],{stdio:['pipe','inherit','inherit']});
  for(let i=0;i<n;i++){
    const d=await p.evaluate(t=>{draw(t);return document.getElementById('c').toDataURL('image/jpeg',.93)},i/fps);
    if(!ff.stdin.write(Buffer.from(d.split(',')[1],'base64'))) await new Promise(r=>ff.stdin.once('drain',r));
  }
  ff.stdin.end(); await new Promise(r=>ff.on('close',r)); await b.close();
})();
