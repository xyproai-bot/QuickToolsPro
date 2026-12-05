# HANDOFF：Quick Tools Pro

- **是什麼：** After Effects 的 CEP 擴充面板。這個 repo 是公開的，客人從 GitHub Release 下載安裝檔，所以不要放任何私人資料。
- **現況：** `main` 停在 v1.0.11（Release 也是 v1.0.11）。本機開發用的安裝腳本在 `wip/285k-uncommitted` 分支。
- **進行中：** `wip/layout-redesign`（ROG）。面板改成小卡片排版，刪掉維護者用不到的工具，Wiggle 改成直接在面板上調。
  - 留下的工具：Ease 拉桿、錨點九宮格＋Set Null、Wiggle、Stagger＋Align Time、Time Remap、新加的 Loop Keys 和 Comp Setter（勾選才改寬、高、FPS、長度）、專案工具（Relink／Sort／Collect／Reduce／Stats／Find & Replace＋一顆寬的 PURGE）、顯示工具名稱。
  - 版面：卡片兩兩配對讓每排對齊。窄面板 2 欄（Ease＋Time Remap／Anchor＋Wiggle／Stagger＋Loop Keys，Comp Setter 和 Project 各佔一整排），寬面板（560px 以上）4 欄，很窄（260px 以下）1 欄。
  - 主題色只留紅色。錨點的 Mode 下拉選單和 Ignore Mask 都拿掉了，固定用 Selection、不忽略遮罩。
  - 刪掉的工具只拿掉面板上的按鈕，JSX 裡的函式還在，之後再清。
  - **還沒在 AE 實測。** ROG 的舊版 v1.0.11 裝在 Program Files（要系統管理員權限才能改），沒動它，備份在 `%LOCALAPPDATA%\QuickToolsPro_backup_v1.0.11_20261205`。新版另外裝成測試面板 `%APPDATA%\Adobe\CEP\extensions\com.xcmotion.quicktoolpro.dev`（AE 選單叫「Quick Tool Pro 2.0 (dev)」，manifest 只在那份改了 ID）。改程式後要再複製一次過去。PlayerDebugMode 已經開好。
- **下一步：** 使用者重開 AE 後打開 dev 面板，開一個新的空專案測 Wiggle（套用、再按一次、移除）、Loop Keys、Comp Setter 和其他按鈕。測過再談發版。
- **發版：** Windows 用 Inno Setup 做 `QuickToolsPro-Setup.exe`，Mac 打包成 `QuickToolsPro-Mac.tar.gz`，兩個都上傳到 GitHub Release。安裝檔不要 commit 進 repo。
- **已知小問題：** `jsx/jsx/` 是一份沒在用的舊重複檔，還沒刪。
- **以後：** 要收費上架的話，還缺授權機制和販售平台，等使用者決定。

（285K 建立，refs xyproai-bot/ops#4；12/05 ROG 更新）
