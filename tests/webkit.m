// Native WebKit compatibility smoke test. A private, offscreen view reads the single game file.
#import <Cocoa/Cocoa.h>
#import <WebKit/WebKit.h>
static WKWebView *view;
static NSWindow *win;
static int tries;
void finish(int rc) {fflush(stdout);exit(rc);}
void probe(void) {
 [view evaluateJavaScript:@"JSON.stringify([document.querySelector('#loading')?.hidden && !document.querySelector('#afterlight'),document.querySelector('#loadText')?.textContent,window.webErrors,typeof gl==='undefined'?null:!!gl,typeof time==='undefined'?null:time])"
        completionHandler:^(id result, NSError *err){
   NSLog(@"WebKit %@ %@",result,err?:@"");
   if(![result hasPrefix:@"[true"]){
     if(++tries>7){finish(1);return;}
     dispatch_after(dispatch_time(DISPATCH_TIME_NOW,NSEC_PER_SEC),dispatch_get_main_queue(),^{probe();});
     return;
   }
   [view evaluateJavaScript:@"(() => {const t0=time; setMode(true,true);for(let j=0;j<140;j++)pilot(1/90);render();return JSON.stringify({t0,time,orbit,lock:locked,dist:pos.length(),resolution:[canvas.width,canvas.height],error:gl.getError(),renderer:gl.getParameter(gl.RENDERER),js:window.webErrors})})()" completionHandler:^(id state, NSError *err){
     NSLog(@"WebKit test %@ %@",state,err?:@"");
     if(err||![state containsString:@"\"error\":0"]){finish(1);return;}
     [view takeSnapshotWithConfiguration:nil completionHandler:^(NSImage* image,NSError *err){
       if(image) {
         NSBitmapImageRep* bitmap=[NSBitmapImageRep imageRepWithData:image.TIFFRepresentation];
         [[bitmap representationUsingType:NSBitmapImageFileTypePNG properties:@{}] writeToFile:[NSTemporaryDirectory() stringByAppendingPathComponent:@"flight-webkit.png"] atomically:YES];
       }
       finish(0);
     }];
   }];
 }];
}
int main(int argc,const char* argv[]){
 @autoreleasepool {
   if(argc<2)return 1;
   [NSApplication sharedApplication];
   [NSApp setActivationPolicy:NSApplicationActivationPolicyProhibited];
   [NSApp finishLaunching];
   WKWebViewConfiguration* conf=[WKWebViewConfiguration new];
   conf.websiteDataStore=WKWebsiteDataStore.nonPersistentDataStore;
   [conf.userContentController addUserScript:[[WKUserScript alloc] initWithSource:@"window.webErrors=[];window.addEventListener('error',e=>webErrors.push(e.message));console.error=(...e)=>webErrors.push(e.join(' '));" injectionTime:WKUserScriptInjectionTimeAtDocumentStart forMainFrameOnly:YES]];
   NSRect bounds=NSMakeRect(-4000,-4000,1280,800);
   win=[[NSWindow alloc] initWithContentRect:bounds styleMask:NSWindowStyleMaskBorderless backing:NSBackingStoreBuffered defer:NO];
   view=[[WKWebView alloc] initWithFrame:NSMakeRect(0,0,1280,800) configuration:conf];
   win.contentView=view;
   [win orderBack:nil];
   NSURL *url=[NSURL fileURLWithPath:[NSString stringWithUTF8String:argv[1]]];
   [view loadFileURL:url allowingReadAccessToURL:url];
   dispatch_after(dispatch_time(DISPATCH_TIME_NOW,2*NSEC_PER_SEC),dispatch_get_main_queue(),^{probe();});
   dispatch_after(dispatch_time(DISPATCH_TIME_NOW,15*NSEC_PER_SEC),dispatch_get_main_queue(),^{finish(2);});
   [NSApp run];
 }
 return 0;
}
