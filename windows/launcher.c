/* VoiceTrace 2.5 Windows x64 */
#include "winapi.h"
#define BAD ((H)-1)
#define APP L"声迹  VoiceTrace  2.5"
#define CLASS L"VoiceTrace.Launcher.2.5"
#define PY L".runtime\\Scripts\\python.exe"
#define UV L"uv.exe"
#define PORT L"service.port"
#define STATUS 0x8021
#define READY 0x8022
#define FINISHED 0x8023
#define LOGFILE L"setup.log"
#define CAT lstrcatW
#define CP lstrcpyW
static H instance,window,brush,heading,basic,go,asr,sep,status,bar,cancel,link,normal,small,head;
static volatile int stopping;
static int active,online,leaving,mode,dpi;
static W home[512],tar[512],command[1600],url[80];
static H logHandle;
static const W *const running=L"增强服务已启动。模型进度见分析台，使用时请保留此窗口。";
static int valid(H h){return h&&h!=BAD;}
static void drop(H h){if(valid(h))CloseHandle(h);}
static int exists(Str p){U f=GetFileAttributesW(p);return f!=0xffffffff&&!(f&16);}
static int folder(Str p){
 if(CreateDirectoryW(p,0))return 1;
 if(GetLastError()!=183)return 0;
 U flags=GetFileAttributesW(p);
 return flags!=0xffffffff&&(flags&16)&&!(flags&0x400);
}
static int writeFile(Str path,const void*bytes,U n){
 H h=CreateFileW(path,0x40000000,1,0,2,128,0);U done=0;
 if(!valid(h))return 0;
 int ok=WriteFile(h,bytes,n,&done,0)&&done==n;CloseHandle(h);return ok;
}
static U readFile(Str path,B*out,U n){
 H h=CreateFileW(path,0x80000000,7,0,3,128,0);U done=0;
 if(valid(h)){if(!ReadFile(h,out,n,&done,0))done=0;CloseHandle(h);}
 return done;
}
static void logText(const char*msg){U n=0,k;while(msg[n])n++;if(valid(logHandle))WriteFile(logHandle,msg,n,&k,0);}
static int place(Str path,const B *data,const B *end){
 return writeFile(L"payload.tmp",data,(U)(end-data))&&MoveFileExW(L"payload.tmp",path,9);
}
#define BLOB(name) extern const B name[],name##_end[]
BLOB(page);BLOB(server);BLOB(models);BLOB(setup);
#include "location.h"
static void progress(int percent,Str s){PostMessageW(window,STATUS,(Z)percent,(I)s);}
static int launch(Str path,Str args,int stage){
 W exe[580];StartInfo si={0};PInfo pi={0};Sec sa={sizeof(Sec),0,1};
 if(path[0]&&path[1]==':')CP(exe,path);else CAT(CAT(CP(exe,home),L"\\"),path);
 CAT(CAT(CAT(CP(command,L"\""),exe),L"\" "),args);
 H input=CreateFileW(L"NUL",0x80000000,3,&sa,3,128,0);
 si.size=sizeof(si);si.flags=0x100;si.input=input;si.output=si.error=logHandle;
 H job=CreateJobObjectW(0,0);
 int ok=valid(input)&&!stopping&&CreateProcessW(exe,command,0,0,1,0x08000004,0,home,&si,&pi);
 drop(input);
 if(!ok){logText("\nCould not start process.\n");drop(job);return 0;}
 int grouped=job&&AssignProcessToJobObject(job,pi.process);
 if(ResumeThread(pi.thread)==0xffffffff)TerminateProcess(pi.process,2);
 drop(pi.thread);int prev=0,opened=0;
 while(WaitForSingleObject(pi.process,230)==258){
  if(stopping){
   if(!grouped||!TerminateJobObject(job,1))TerminateProcess(pi.process,1);
   WaitForSingleObject(pi.process,5000);break;
  }
  if(stage==1){
   B phase=0;
   if(readFile(L"phase.txt",&phase,1)&&phase!=prev){
    prev=phase;
    if(phase=='1')progress(49,L"正在准备 FFmpeg 音视频解码器…");
    if(phase=='2')progress(57,L"正在安装中文歌词识别组件…");
    if(phase=='3')progress(68,L"正在安装人声分离组件。初次下载可能需要几分钟。");
    if(phase=='4')progress(83,L"正在检查解码器和已选组件…");
   }
  }
  if(stage==2&&!opened){
   B buf[8];U len=readFile(PORT,buf,7),port=0;
   for(U j=0;j<len&&buf[j]>='0'&&buf[j]<='9';j++)port=port*10+buf[j]-'0';
   if(port>=8765&&port<=8795){opened=1;PostMessageW(window,READY,port,0);}
  }
 }
 U code=1;GetExitCodeProcess(pi.process,&code);drop(pi.process);drop(job);
 return !stopping&&!code;
}
/* Pinned Windows wheel, downloaded on request only */
#define WHEEL L"uv-0.9.18.zip"
#define UVEXTRACT L"uv-pkg\\uv-0.9.18.data\\scripts\\uv.exe"
static const W resource[]=L"/packages/11/0b/50e13ebc1eedb36d88524b7740f78351be33213073e3faf81ac8925d0c6e/uv-0.9.18-py3-none-win_amd64.whl";
static int trusted(B*buf,U n){
 static const B expected[]={0xc8,0x2b,0x0e,0x2e,0x36,0xb3,0x3e,0x21,0x46,0xfb,0xa5,0xf0,0xae,0x69,0x06,0xb9,0x67,0x9b,0x3b,0x5f,0xe6,0xa7,0x12,0xe5,0xd6,0x24,0xe4,0x5e,0x44,0x1e,0x58,0xe9};
 H alg=0; B got[32];if(!n||BCryptOpenAlgorithmProvider(&alg,L"SHA256",0,0))return 0;
 int ok=!BCryptHash(alg,0,0,buf,n,got,32);BCryptCloseAlgorithmProvider(alg,0);
 if(!ok)return 0;
 for(U i=0;i<32;i++)if(got[i]!=expected[i])return 0;
 return 1;
}
#define MAXZIP (28*1024*1024)
static int fetch(B *buf){
 int ok=0;H conn=0,req=0;
 H ws=WinHttpOpen(L"VoiceTrace/2.5",4,0,0,0);
 if(!ws)return 0;
 WinHttpSetTimeouts(ws,10000,12000,15000,25000);
 conn=WinHttpConnect(ws,L"files.pythonhosted.org",443,0);if(!conn)goto done;
 req=WinHttpOpenRequest(conn,L"GET",resource,0,0,0,0x00800000);
 if(!req||!WinHttpSendRequest(req,0,0,0,0,0,0)||!WinHttpReceiveResponse(req,0))goto done;
 U s=0,z=4,bytes=0,n=0;
 if(!WinHttpQueryHeaders(req,0x20000013,0,&s,&z,0)||s!=200)goto done;
 while(bytes<MAXZIP&&!stopping){
  if(!WinHttpReadData(req,buf+bytes,65536<MAXZIP-bytes?65536:MAXZIP-bytes,&n))goto done;
  if(!n)break;
  bytes+=n;progress(4+bytes/1100000,L"下载运行环境管理器 uv · 约 22 MB");
 }
 if(!stopping&&trusted(buf,bytes))ok=writeFile(WHEEL,buf,bytes);
 done:
 if(req)WinHttpCloseHandle(req);
 if(conn)WinHttpCloseHandle(conn);
 WinHttpCloseHandle(ws);
 return ok;
}
static Str installUV(void){
 progress(3,L"准备首次下载，正在检查运行环境…");
 U sys=GetSystemDirectoryW(tar,460);
 if(!sys||sys>=460||!exists(CAT(tar,L"\\tar.exe")))return L"未找到系统 tar.exe，需要 Windows 10 1803 或更高版本。";
 B*buf=VirtualAlloc(0,MAXZIP,0x3000,4);
 if(!buf)return L"内存不足，请关闭部分应用后重试。";
 int ok=trusted(buf,readFile(WHEEL,buf,MAXZIP))||fetch(buf);
 VirtualFree(buf,0,0x8000);
 if(!ok)return L"运行环境下载或校验失败。请检查网络、磁盘和 PyPI 访问。";
 progress(26,L"校验通过，正在展开运行环境…");
 if(!folder(L"uv-pkg")||!launch(tar,L"-xf " WHEEL L" -C uv-pkg",0))return L"无法展开安装包。请查看安装日志。";
 Str src=exists(UVEXTRACT)?UVEXTRACT:L"uv-pkg\\uv\\uv.exe";
 if(!exists(src))src=L"uv-pkg\\uv.exe";
 if(!exists(src)||!CopyFileW(src,L"uv.new",0)||!MoveFileExW(L"uv.new",UV,9))return L"无法准备 uv.exe，请检查安装目录写入权限。";
 DeleteFileW(WHEEL);
 return 0;
}
static Str enhanced(void){
 if(!exists(UV)){Str err=installUV();if(err)return err;}
 if(stopping)return 0;
 if(!exists(PY)){
  progress(33,L"正在为声迹准备独立的 Python 3.12 环境…");
  if(!launch(UV,L"venv --no-config --managed-python --python 3.12 .runtime",0))return L"独立 Python 环境创建失败。请检查网络并查看日志。";
 }
 W args[256];
 CP(args,L"-I -X utf8 windows\\setup.py 0");
 args[lstrlenW(args)-1]=(W)('0'+mode);
 DeleteFileW(L"phase.txt");
 progress(44,L"正在核对本机已有组件…");
 if(!launch(PY,args,1))return L"组件准备失败。请查看日志，可取消部分选项再试。";
 CP(args,L"-I -X utf8 -u backend\\server.py --port 8765 --open --port-file " PORT);
 if(mode&2)CAT(args,L" --demucs");
 if(mode&1)CAT(args,L" --whisper small");
 DeleteFileW(PORT);
 progress(91,L"正在启动服务，即将打开分析台…");
 if(!launch(PY,args,2))return L"本机服务未能继续运行，详情请看安装日志。";
 return 0;
}
static U work(H ignored){
 (void)ignored;
 Sec sa={sizeof(Sec),0,1};
 logHandle=CreateFileW(LOGFILE,0x40000000,3,&sa,2,128,0);
 Str err=L"无法写入安装日志。请检查磁盘空间和文件权限。";
 if(valid(logHandle)){
  logText("VoiceTrace 2.5 | Windows x64 | local setup\n");
  err=enhanced();
  if(err&&!stopping){
   logText("\n");
   extern int WideCharToMultiByte(U,U,Str,int,char*,int,const char*,int*);
   char b[512];if(WideCharToMultiByte(65001,0,err,-1,b,sizeof b,0,0))logText(b);
  }
  drop(logHandle);
 }
 PostMessageW(window,FINISHED,0,(I)err);return 0;
}
static int px(int v){return (v*dpi+48)/96;}
static H font(int pt,U weight){return CreateFontW(-px(pt),0,0,0,weight,0,0,0,1,0,0,5,0,L"Microsoft YaHei UI");}
static H control(Str cls,Str text,U id,U style,int x,int y,int w,int h,H f){
 H child=CreateWindowExW(0,cls,text,0x40000000|style,px(x),px(y),px(w),px(h),window,(H)(Z)id,instance,0);
 pageWindows[makingMain][counts[makingMain]++]=child;
 SendMessageW(child,0x30,(Z)f,1);return child;
}
static H label(Str text,int x,int y,int w,int h,H f){
 return control(L"STATIC",text,0,128,x,y,w,h,f);
}
static H button(Str text,U id,int x,int y,int w,int h,U type){
 return control(L"BUTTON",text,id,0x10000|type,x,y,w,h,normal);
}
static void controls(void){

 heading=label(L"声迹   VoiceTrace",26,19,315,43,head);
 label(L"2.5     /     WINDOWS   x64",387,31,186,29,small);
 control(L"STATIC",L"",0,16,27,67,518,2,0);
 label(L"基础版",28,87,140,29,normal);
 label(L"离线使用，直接分析本机录音或歌曲。",28,116,344,27,small);
 basic=button(L"打开基础版",101,387,88,156,44,1);
 control(L"STATIC",L"",0,16,27,153,518,2,0);
 label(L"增强版    /    按需下载",28,174,310,30,normal);
 label(L"默认安装音视频解码器。可另选以下组件。",28,206,365,24,small);
 asr=button(L"中文歌词识别  ·  Whisper",102,28,236,300,30,3);
 sep=button(L"人声分离  ·  Demucs",103,28,271,300,30,3);
 SendMessageW(asr,0xf1,1,0);SendMessageW(sep,0xf1,1,0);
 go=button(L"下载并开启增强",104,383,239,160,47,0);
 label(L"首次安装需联网，完整增强建议预留 6 GiB。已安装的组件自动复用。",28,312,519,29,small);
 control(L"STATIC",L"",0,16,27,349,518,2,0);
 status=label(L"请选择版本。音频在本机处理。",28,365,518,30,normal);
 bar=control(L"msctls_progress32",L"",0,0,28,400,515,9,0);
 link=button(L"查看日志",105,28,429,115,34,0);
 button(L"打开安装目录",106,153,429,142,34,0);
 cancel=button(L"取消下载",107,412,429,131,34,0);
 label(L"安装位置",28,490,75,29,normal);
 locationView=control(L"EDIT",L"",211,0x00810880,104,487,325,28,small);
 moveBtn=button(L"更换位置",108,436,483,107,36,0);
 EnableWindow(cancel,0);EnableWindow(link,0);
}
static void update(void){
 EnableWindow(moveBtn,!active);EnableWindow(go,!active||online);EnableWindow(asr,!active);EnableWindow(sep,!active);
 EnableWindow(cancel,active&&!stopping);EnableWindow(link,exists(LOGFILE)||active);
 SetWindowTextW(go,online?L"打开增强版":active?L"正在准备…":exists(PY)?L"检查并开启增强":L"下载并开启增强");
 SetWindowTextW(cancel,online?L"停止服务":L"取消准备");
}
#include "chooser.h"
static void openPath(Str path){
 W full[580];
 if(path!=url && path!=home)path=CAT(CAT(CP(full,home),L"\\"),path);
 if(ShellExecuteW(window,L"open",path,0,home,1)<=32)MessageBoxW(window,L"无法打开。请在安装目录内用浏览器打开 index.html，或用记事本查看 setup.log。",APP,0x30);
}
static void begin(void){
 if(online){openPath(url);return;}
 if(active)return;
 mode=(SendMessageW(asr,0xf0,0,0)==1?1:0)|(SendMessageW(sep,0xf0,0,0)==1?2:0);
 Z freeBytes=0;
 if(GetDiskFreeSpaceExW(home,&freeBytes,0,0)&&freeBytes<(mode?6000ULL:600ULL)*1024*1024&&!exists(PY)){
  if(MessageBoxW(window,L"可用磁盘空间可能不足。是否仍要尝试安装选中的组件？",APP,0x134)!=6)return;
 }
 active=1;stopping=0;update();progress(1,L"准备启动…");
 H t=CreateThread(0,0,work,0,0,0);
 if(t)CloseHandle(t);else PostMessageW(window,FINISHED,0,(I)L"无法启动下载任务。");
}
static void stop(int close){
 if(!active){if(close)DestroyWindow(window);return;}
 if(!stopping&&MessageBoxW(window,online?L"停止本机增强服务？正在处理的任务也会停止。":L"是否取消当前准备？已安装的组件将在下次复用。",APP,0x124)!=6)return;
 stopping=1;leaving=close;update();SetWindowTextW(status,L"正在停止，请稍候…");
}
static I proc(H hwnd,U msg,Z wp,I lp){
 switch(msg){
  case 0x111: if(wp>>16)return 0;
   if(inSetup){
    if((wp&65535)==201)browse();
    if((wp&65535)==202)acceptLocation();
    if((wp&65535)==203){if(installed)showPage(0);else DestroyWindow(hwnd);}
    return 0;
   }
   if(!installed)return 0;
   switch(wp&65535){
    case 101: openPath(L"index.html"); break;
    case 104: begin();break;
    case 105: if(exists(LOGFILE))openPath(LOGFILE);break;
    case 106: openPath(home);break;
    case 107: stop(0);break;
    case 108: if(!active)showPage(1);break;
   } return 0;
  case 0x138:case 0x135:
   SetBkMode((H)wp,1);
   SetTextColor((H)wp,((H)lp==heading||(H)lp==installTitle)?0xDC502B:0x55361A);
   return (I)brush;
  case STATUS:if(!stopping){SetWindowTextW(status,(Str)lp);SendMessageW(bar,0x402,wp,0);}return 0;
  case READY:if(!stopping){
    CP(url,L"http://127.0.0.1:0000/");
    for(int i=20;i>=17;i--){url[i]=(W)('0'+wp%10);wp/=10;}
    online=1;update();SetWindowTextW(status,running);SendMessageW(bar,0x402,100,0);
   }return 0;
  case FINISHED:
   active=online=0;update();DeleteFileW(PORT);SendMessageW(bar,0x402,0,0);
   SetWindowTextW(status,stopping?L"已停止。可重新选择组件或打开基础版。":lp?(Str)lp:L"本机服务已结束。");
   if(leaving)DestroyWindow(hwnd);
   return 0;
  case 0x10: stop(1);return 0;
  case 2: PostQuitMessage(0);return 0;
 }
 return DefWindowProcW(hwnd,msg,wp,lp);
}
void start(void){
 SetDefaultDllDirectories(0x800);
 H mutex=CreateMutexW(0,0,L"Local\\VoiceTraceLauncher-2.5");
 if(!mutex){MessageBoxW(0,L"无法确认启动器状态，请关闭旧版后重试。",APP,16);ExitProcess(1);}
 if(GetLastError()==183){
  H old=FindWindowW(CLASS,0);
  if(old){ShowWindow(old,9);SetForegroundWindow(old);}
  ExitProcess(0);
 }
 /* Hold all older launcher locks for the entire upgrade and service lifetime. */
 H mutex24=CreateMutexW(0,0,L"Local\\VoiceTraceLauncher-2.4");
 if(!mutex24||GetLastError()==183){
  MessageBoxW(0,L"请先停止增强服务并关闭声迹 2.4 启动器，再打开 2.5。升级时请选择原安装目录。",APP,0x30);
  ExitProcess(1);
 }
 H mutex23=CreateMutexW(0,0,L"Local\\VoiceTraceLauncher-2.3");
 if(!mutex23||GetLastError()==183){
  MessageBoxW(0,L"请先停止增强服务并关闭声迹 2.3 启动器，再打开 2.5。升级时请选择原安装目录。",APP,0x30);
  ExitProcess(1);
 }
 H mutex22=CreateMutexW(0,0,L"Local\\VoiceTraceLauncher-2.2");
 if(!mutex22||GetLastError()==183){
  MessageBoxW(0,L"请先停止增强服务并关闭声迹 2.2 启动器，再打开 2.5。升级时请选择原安装目录。",APP,0x30);
  ExitProcess(1);
 }
 H legacyMutex=CreateMutexW(0,0,L"Local\\VoiceTraceLauncher-2.1");
 if(!legacyMutex||GetLastError()==183){
  MessageBoxW(0,L"请先停止增强服务并关闭声迹 2.1 启动器，再打开 2.5。升级时请选择原安装目录。",APP,0x30);
  ExitProcess(1);
 }
 comReady=CoInitializeEx(0,2)>=0;
 U icc[]={8,0x4020};InitCommonControlsEx(icc);
 instance=GetModuleHandleW(0);
 H dc=GetDC(0);dpi=GetDeviceCaps(dc,88);ReleaseDC(0,dc);if(dpi<72)dpi=96;
 int sy=GetSystemMetrics(1),sx=GetSystemMetrics(0);
 if(px(615)>sy)dpi=sy*96/615;
 if(px(590)>sx)dpi=sx*96/590;
 brush=CreateSolidBrush(0xFFFFFF);
 H icon=LoadIconW(instance,(Str)1);
 WClass wc={sizeof(WClass),3,proc,0,0,instance,icon,LoadCursorW(0,(Str)32512),brush,0,CLASS,icon};
 U style=0x00ca0000;
 Rect r={0,0,px(572),px(542)};AdjustWindowRectEx(&r,style,0,0);
 int w=r.r-r.l,h=r.b-r.t;
 if(!RegisterClassExW(&wc)||!(window=CreateWindowExW(0,CLASS,APP,style,(sx-w)/2,(sy-h)/2,w,h,0,0,instance,0))){
  MessageBoxW(0,L"启动器窗口初始化失败。",APP,16);ExitProcess(2);
 }
 normal=font(15,500);small=font(13,400);head=font(24,700);
 makingMain=0;setupControls();makingMain=1;controls();
 Str error=0;
 if(fromInstalled(chosen))error=installAt(chosen);
 showPage(!installed);ShowWindow(window,1);
 SetFocus(inSetup?chooseBtn:basic);
 if(error)MessageBoxW(window,error,APP,0x30);
 Msg m;
 while(GetMessageW(&m,0,0,0)>0){
  if(!IsDialogMessageW(window,&m)){TranslateMessage(&m);DispatchMessageW(&m);}
 }
 if(comReady)CoUninitialize();
 drop(legacyMutex);drop(mutex22);drop(mutex23);drop(mutex24);drop(mutex);ExitProcess(0);
}
