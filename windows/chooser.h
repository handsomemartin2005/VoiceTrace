/* Two pages share the same top-level window and single-instance lock. */
static void setupControls(void){
 installTitle=label(L"选择安装位置",26,21,315,43,head);
 label(L"声迹    /    VoiceTrace  2.4",375,31,193,29,small);
 control(L"STATIC",L"",0,16,27,67,518,2,0);
 label(L"先选磁盘和文件夹，再确认安装。",28,91,514,30,normal);
 label(L"新装可选 D 盘。升级请选择 2.1、2.2 或 2.3 的 VoiceTrace 文件夹。",28,125,520,26,small);
 chooseBtn=button(L"选择文件夹…",201,28,166,156,45,0);
 label(L"自动使用 VoiceTrace 子目录，已有同名目录时不重复创建。",195,170,345,45,small);
 label(L"最终安装目录",28,232,505,29,normal);
 dirView=control(L"EDIT",L"",210,0x00810880,28,265,515,30,normal);
 freeView=label(L"",28,306,515,30,small);
 control(L"STATIC",L"",0,16,27,349,518,2,0);
 label(L"增强版也保存在这里",28,369,515,30,normal);
 label(L"确认后可选择基础版或增强版。Python、模型、下载缓存与临时音轨均放在上方目录。下次双击该目录里的 VoiceTrace.exe 即可。",28,403,515,60,small);
 previousBtn=button(L"取消",203,28,476,112,40,0);
 confirmBtn=button(L"安装并继续",202,370,476,173,40,1);
 EnableWindow(confirmBtn,0);
}
static void showPage(int setupPage){
 inSetup=setupPage;
 if(inSetup){
  chosen[0]=0;SetWindowTextW(dirView,L"尚未选择文件夹");EnableWindow(confirmBtn,0);
  SetWindowTextW(confirmBtn,L"安装并继续");SetWindowTextW(previousBtn,installed?L"返回":L"取消");
  SetWindowTextW(installTitle,installed?L"更换安装位置":L"选择安装位置");
  SetWindowTextW(freeView,installed?L"更换位置会保留旧目录。不会搬移或删除旧模型。":L"确认前不会安装软件或下载任何组件。");
 }else{
  SetWindowTextW(locationView,home);SetWindowTextW(status,L"请选择版本。音频在本机处理。");
  SendMessageW(bar,0x402,0,0);update();
 }
 for(int p=0;p<2;p++)for(int i=0;i<counts[p];i++)
  ShowWindow(pageWindows[p][i],p==!inSetup?5:0);
 SetFocus(inSetup?chooseBtn:basic);
}
static void acceptLocation(void){
 if(!chosen[0])return;
 Str error=installAt(chosen);
 if(error){
  MessageBoxW(window,error,APP,0x30);
  if(!installed)SetWindowTextW(previousBtn,L"取消");
  return;
 }
 showPage(0);
}
