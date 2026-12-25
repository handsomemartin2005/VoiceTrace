/* Location choice and portable install. All writes are behind explicit confirmation
   or the install marker beside the already installed VoiceTrace.exe. */
#define SUBFOLDER L"VoiceTrace"
#define ENTRY L"VoiceTrace.exe"
#define MARKER L"VoiceTrace.install"
#define ROOT_LIMIT 175
#define CURRENT 25
#define OLD24 24
#define OLD23 23
#define OLD22 22
#define OLD21 21
static const B signature[]="VoiceTrace/2.5\r\n";
static const B signature24[]="VoiceTrace/2.4\r\n";
static const B signature23[]="VoiceTrace/2.3\r\n";
static const B signature22[]="VoiceTrace/2.2\r\n";
static const B signature21[]="VoiceTrace/2.1\r\n";
_Static_assert(sizeof(signature24)==sizeof(signature)&&sizeof(signature21)==sizeof(signature)&&sizeof(signature22)==sizeof(signature)&&sizeof(signature23)==sizeof(signature),"Marker length");
static W moduleName[1024],chosen[512],previous[512],auxPath[768],diskText[280],pickerPath[512];
static W fullTarget[768],folderParent[1024];
static int comReady,installed;
static H dirView,chooseBtn,confirmBtn,freeView,previousBtn,installTitle,locationView,moveBtn;
static H pageWindows[2][36];
static int counts[2],makingMain,inSetup;

static W *join(W*dst,Str base,Str leaf){
 CP(dst,base);int n=lstrlenW(base);
 if(n&&base[n-1]!='\\')CAT(dst,L"\\");
 return CAT(dst,leaf);
}
static int marked(Str path){
 B b[sizeof(signature)];U n=readFile(join(auxPath,path,MARKER),b,sizeof b);
 if(n!=sizeof(signature)-1)return 0;
 int isCurrent=1,isOld24=1,isOld23=1,isOld22=1,isOld21=1;
 for(U i=0;i<n;i++){
  if(b[i]!=signature[i])isCurrent=0;
  if(b[i]!=signature24[i])isOld24=0;
  if(b[i]!=signature23[i])isOld23=0;
  if(b[i]!=signature22[i])isOld22=0;
  if(b[i]!=signature21[i])isOld21=0;
 }
 return isCurrent?CURRENT:isOld24?OLD24:isOld23?OLD23:isOld22?OLD22:isOld21?OLD21:0;
}
static int upgrade(int version){return version==OLD24||version==OLD23||version==OLD22||version==OLD21;}
static int fromInstalled(W *dest){
 U len=GetModuleFileNameW(0,moduleName,1024);
 if(!len||len>=1024){moduleName[0]=0;return 0;}
 CP(folderParent,moduleName);
 while(len&&folderParent[len-1]!='\\')len--;
 if(!len||len>ROOT_LIMIT+1||lstrcmpiW(folderParent+len,ENTRY))return 0;
 folderParent[len-1]=0;
 if(!marked(folderParent))return 0;
 CP(dest,folderParent);return 1;
}
static Str candidate(Str base,W*result){
 int n=lstrlenW(base);result[0]=0;
 if(n<3||base[1]!=':'||base[2]!='\\')return L"请选择本机磁盘或有盘符的移动硬盘文件夹。";
 if(n>ROOT_LIMIT)return L"目录太长，请使用较短的路径，例如 D:\\软件。";
 W part[256];CP(part,base);
 while(n>3&&part[n-1]=='\\')part[--n]=0;
 int i=n;while(i>0&&part[i-1]!='\\')i--;
 if(!lstrcmpiW(part+i,SUBFOLDER)||marked(part))CP(result,part);
 else join(result,part,SUBFOLDER);
 if(lstrlenW(result)>ROOT_LIMIT){result[0]=0;return L"路径太长，请在磁盘根目录附近选择文件夹。";}
 return 0;
}
/* IFileOpenDialog with FOS_PICKFOLDERS / FOS_FORCEFILESYSTEM. */
typedef struct {U a;US b,c;B d[8];} Guid;
typedef struct {H parent,root;W *label;Str title;U flags;H callback;I param;int image;} Browse;
typedef struct {H*vt;} ComInterface;
typedef int (*OptionsFn)(H,U*);
typedef int (*SetFlagsFn)(H,U);
typedef int (*TitleFn)(H,Str);
typedef int (*DialogFn)(H,H);
typedef int (*ItemFn)(H,H*);
typedef int (*DisplayFn)(H,U,W**);
typedef U (*ReleaseFn)(H);
#define METHOD(obj,type,slot) ((type)(((ComInterface*)(obj))->vt[(slot)]))
static int shellSelect(W*dest){
 static const Guid cls={0xdc1c5a9c,0xe88a,0x4dde,{0xa5,0xa1,0x60,0xf8,0x2a,0x20,0xae,0xf7}};
 static const Guid iid={0xd57c7288,0xd4ad,0x4768,{0xbe,0x02,0x9d,0x96,0x95,0x32,0xd9,0x60}};
 H dlg=0,item=0;W *s=0;int result=-1;
 if(comReady&&CoCreateInstance(&cls,0,1,&iid,&dlg)>=0&&dlg){
  U flags=0;
  if(METHOD(dlg,OptionsFn,10)(dlg,&flags)>=0&&
     METHOD(dlg,SetFlagsFn,9)(dlg,flags|0x02000868u)>=0){
   METHOD(dlg,TitleFn,17)(dlg,L"选择安装位置 · 确认前可查看最终目录");
   METHOD(dlg,TitleFn,18)(dlg,L"选择文件夹");
   int hr=METHOD(dlg,DialogFn,3)(dlg,window);
   if((U)hr==0x800704c7u)result=0;
   else if(hr>=0&&METHOD(dlg,ItemFn,20)(dlg,&item)>=0&&item&&
        METHOD(item,DisplayFn,5)(item,0x80058000u,&s)>=0&&s){
    if(lstrlenW(s)>=510)result=-2;
    else {CP(dest,s);result=1;}
   }
  }
  if(s)CoTaskMemFree(s);
  if(item)METHOD(item,ReleaseFn,2)(item);
  METHOD(dlg,ReleaseFn,2)(dlg);
 }
 if(result!=-1)return result;
 /* Fallback for machines without the common item dialog. */
 W labelText[280];
 Browse info={window,0,labelText,L"选择声迹和增强组件的安装位置",comReady?0x51u:1u,0,0,0};
 H pidl=SHBrowseForFolderW(&info);
 if(!pidl)return 0;
 int ok=SHGetPathFromIDListW(pidl,dest);
 CoTaskMemFree(pidl);
 return ok?1:-1;
}
static void number(W *out,Z n){
 W rev[28];int i=0;do{rev[i++]=(W)('0'+n%10);n/=10;}while(n);
 W *p=out+lstrlenW(out);while(i)*p++=rev[--i];*p=0;
}
static void showSpace(Str base){
 Z free=0;
 if(GetDiskFreeSpaceExW(base,&free,0,0)){
  CP(diskText,L"目标磁盘可用约 ");number(diskText,free>>30);CAT(diskText,L".");number(diskText,((free&0x3fffffffULL)*10)>>30);
  CAT(diskText,L" GiB    ·    完整增强版建议预留 6 GiB");
 }else CP(diskText,L"无法预估剩余空间。完整增强版建议预留 6 GiB。");
 SetWindowTextW(freeView,diskText);
}
static void browse(void){
 int pick=shellSelect(pickerPath);
 if(!pick)return;
 chosen[0]=0;EnableWindow(confirmBtn,0);SetWindowTextW(dirView,L"请重新选择文件夹");
 SetWindowTextW(freeView,L"");
 if(pick<0){MessageBoxW(window,L"路径过长或无法访问，请重新选择本机文件夹。",APP,0x30);return;}
 W next[512];Str error=candidate(pickerPath,next);
 if(error){MessageBoxW(window,error,APP,0x30);return;}
 CP(chosen,next);SetWindowTextW(dirView,chosen);showSpace(pickerPath);
 int known=marked(chosen);
 if(upgrade(known)){
  CP(diskText,known==OLD24?L"已找到 2.4":known==OLD23?L"已找到 2.3":known==OLD22?L"已找到 2.2":L"已找到 2.1");
  CAT(diskText,L"。升级会保留增强环境、模型和缓存。");
  SetWindowTextW(freeView,diskText);
 }
 SetWindowTextW(confirmBtn,upgrade(known)?L"升级到 2.5":known==CURRENT?L"使用已有安装":L"安装并继续");
 EnableWindow(confirmBtn,1);SetFocus(confirmBtn);
}

static int localEnv(Str key,Str path){
 return SetEnvironmentVariableW(key,join(auxPath,home,path));
}
/* Stage 1 is uv itself, before the private Python runtime even exists. */
static int configure(void){
 return localEnv(L"TMP",L"tmp")&&localEnv(L"TEMP",L"tmp")&&localEnv(L"TMPDIR",L"tmp")
   &&localEnv(L"UV_CACHE_DIR",L"cache\\uv")&&localEnv(L"UV_PYTHON_INSTALL_DIR",L"managed-python")
   &&localEnv(L"UV_PYTHON_BIN_DIR",L"bin")&&localEnv(L"UV_TOOL_BIN_DIR",L"bin")&&localEnv(L"UV_TOOL_DIR",L"tools")
   &&localEnv(L"UV_CREDENTIALS_DIR",L"cache\\uv-credentials")&&localEnv(L"PIP_CACHE_DIR",L"cache\\pip")
   &&localEnv(L"XDG_CACHE_HOME",L"cache")&&localEnv(L"XDG_DATA_HOME",L"cache\\data")
   &&localEnv(L"TORCH_HOME",L"models\\torch")&&localEnv(L"HF_HOME",L"models\\huggingface")
   &&localEnv(L"HF_HUB_CACHE",L"models\\huggingface\\hub")&&localEnv(L"HUGGINGFACE_HUB_CACHE",L"models\\huggingface\\hub")
   &&localEnv(L"HF_XET_CACHE",L"models\\huggingface\\xet")&&localEnv(L"HF_ASSETS_CACHE",L"models\\huggingface\\assets")
   &&SetEnvironmentVariableW(L"UV_PYTHON_INSTALL_BIN",L"0")&&SetEnvironmentVariableW(L"UV_PYTHON_INSTALL_REGISTRY",L"0")
   &&SetEnvironmentVariableW(L"UV_PYTHON_NO_REGISTRY",L"1")&&SetEnvironmentVariableW(L"UV_NO_MODIFY_PATH",L"1")
   &&SetEnvironmentVariableW(L"UV_NO_CONFIG",L"1")&&SetEnvironmentVariableW(L"UV_NO_SYSTEM_CONFIG",L"1")
   &&SetEnvironmentVariableW(L"PYTHONUTF8",L"1")&&SetEnvironmentVariableW(L"PYTHONIOENCODING",L"utf-8");
}
/* Replace the launcher before touching existing payloads. A locked EXE leaves the
   old launcher intact. A 2.5 launcher can retry interrupted upgrades from 2.1, 2.2, 2.3 or 2.4.
   Earlier installers refuse a directory carrying the 2.5 marker. */
static int prepareEntry(int known){
 join(fullTarget,home,ENTRY);
 if(lstrcmpiW(moduleName,fullTarget)){
  if(!CopyFileW(moduleName,L"VoiceTrace.new",0)||!MoveFileExW(L"VoiceTrace.new",fullTarget,9))return 0;
 }
 if(upgrade(known)){
  if(!writeFile(L"VoiceTrace.install.new",signature,sizeof(signature)-1))return 0;
  if(!MoveFileExW(L"VoiceTrace.install.new",MARKER,9))return 0;
 }
 return 1;
}
static Str installAt(Str target){
 if(!moduleName[0]||lstrlenW(target)>ROOT_LIMIT||lstrlenW(target)<4||target[1]!=':'||target[2]!='\\')
  return L"无法取得程序路径，请移至较短的本机路径后重试。";
 U attr=GetFileAttributesW(target);
 if(attr!=0xffffffff&&(!(attr&16)||(attr&0x400)))return L"目标位置不是普通文件夹，请换一个目录。";
 if(attr==0xffffffff&&!folder(target))return L"无法创建目标文件夹。请检查所选磁盘和写入权限。";
 int known=marked(target);
 if(!known&&!PathIsDirectoryEmptyW(target))return L"最终目录已有其他文件。为避免覆盖，请另选一个空目录或其他上级文件夹。";
 if(!SetCurrentDirectoryW(target))return L"无法访问所选目录，请换一个位置。";
 CP(previous,home);CP(home,target);
 if((known||writeFile(MARKER,signature,sizeof(signature)-1))
   &&folder(L"backend")&&folder(L"windows")&&folder(L"tmp")&&folder(L"cache")&&folder(L"cache\\uv")
   &&configure()&&prepareEntry(known)
   &&place(L"index.html",page,page_end)&&place(L"backend\\server.py",server,server_end)
   &&place(L"backend\\models.py",models,models_end)&&place(L"windows\\setup.py",setup,setup_end)){
  installed=1;
  return 0;
 }
 CP(home,previous);
 if(installed&&(!SetCurrentDirectoryW(home)||!configure()))installed=0;
 return L"写入所选目录失败，请检查权限、空间和文件占用。不会改用其他磁盘。";
}

