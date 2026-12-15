export class Poller{
 constructor({check,visible=()=>!document.hidden,clock=globalThis,interval=30000,onError=()=>{}}){Object.assign(this,{check,visible,clock,interval,onError});this.busy=false;this.stopped=true;this.failures=0;}
 start(){this.stopped=false;this.schedule();}
 stop(){this.stopped=true;this.clock.clearTimeout(this.timer);}
 schedule(){this.clock.clearTimeout(this.timer);if(!this.stopped&&this.visible())this.timer=this.clock.setTimeout(()=>this.tick(),Math.min(this.interval*2**this.failures,300000));}
 async tick(){if(this.stopped||this.busy||!this.visible())return;this.busy=true;try{await this.check();this.failures=0;}catch(e){this.failures=Math.min(4,this.failures+1);this.onError(e);}finally{this.busy=false;this.schedule();}}
 visibility(){this.clock.clearTimeout(this.timer);if(this.visible())this.tick();}
}
