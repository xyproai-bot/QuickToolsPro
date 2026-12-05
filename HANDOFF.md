# HANDOFF：Quick Tools Pro

- **是什麼：** After Effects 的 CEP 擴充面板。這個 repo 是公開的，客人從 GitHub Release 下載安裝檔，所以不要放任何私人資料。
- **現況：** `main` 停在 v1.0.11（Release 也是 v1.0.11）。本機開發用的安裝腳本在 `wip/285k-uncommitted` 分支。
- **進行中：** `wip/layout-redesign`（ROG）。面板改成小卡片排版，刪掉維護者用不到的工具，Wiggle 改成直接在面板上調。
  - 留下的工具：Ease 拉桿、錨點九宮格＋Set Null、Wiggle、Stagger＋Align Time、Time Remap、新加的 Loop Keys 和 Comp Setter（勾選才改寬、高、FPS、長度）、專案工具（Relink／Sort／Collect／Reduce／Stats／Find & Replace／Save PNG／Trim Comp／Precompose Each＋一顆寬的 PURGE）、Audio Ref（在預合成裡按 Bring In，把上層 comp 的聲音照時間對好放進來，設成上鎖的參考圖層、關掉畫面；再按會更新，Remove 刪掉）、顯示工具名稱。
  - 版面：卡片兩兩配對讓每排對齊。窄面板 2 欄（Ease＋Time Remap／Anchor＋Wiggle／Stagger＋Loop Keys，Comp Setter 和 Project 各佔一整排），480px 以上 3 欄（Audio Ref 在 Stagger 下面，Comp Setter 和 Project 各佔一整排），760px 以上 4 欄，很窄（260px 以下）1 欄。點卡片標題可以摺起來，會記住（localStorage `qtp_folded`）。多欄時摺起一張，同一排另一張還是一樣高，要兩張都摺才省空間。
  - 主題色只留紅色。錨點的 Mode 下拉選單和 Ignore Mask 都拿掉了，固定用 Selection、不忽略遮罩。
  - 刪掉的工具只拿掉面板上的按鈕，JSX 裡的函式還在，之後再清。
  - **AE 實測（12/05，ROG，AE 2025）：** 使用者自己按過說可以用。另外用腳本在空專案跑過：Wiggle（套用、再按不會疊、改數值、保留別人的運算式、分開的 X/Y/Z、3D、循環頭尾一樣、移除）、Loop Keys（只選圖層、只選屬性、保留別人的運算式、移除）、Comp Setter（寬高 FPS 長度、秒數、擋錯誤值、沒選就改開著的 comp）、Stagger（沒選 key 移圖層、選 key 只移 key）全部通過。
  - **AE 2027 實測（12/05，ROG）：** 用腳本在空專案跑 Save PNG（寫出檔案、同名自動加 _2；專案沒存檔時會跳選資料夾，這段是用替身測的）、Trim Comp（照選取圖層或工作區、上鎖圖層也會移、comp 標記跟著移）、Precompose Each（各自預合成、保留進出點、key 跟著進去），20 項全部通過。面板的 UI 還沒在 2027 裡實際點過。
  - **Audio Ref 實測（12/05，ROG，AE 2027）：** 三層巢狀（MAIN > Dance > Face），時間偏移正確、關掉聲音的圖層會跳過、再按不會疊、Remove、拉長過的預合成會擋下並說明、最上層 comp 會擋下，全部通過。用「Convert Audio to Keyframes」量過：參考圖層的聲音不會跑進上層 comp（音量 0，對照組 26）。只沿著第一個用到這個 comp 的地方往上找；預合成圖層有時間重映射或拉長就停在那一層。
  - ExtendScript 的正規式裡，字元集合 `[...]` 中的 `/` 一定要跳脫，不然整份 JSX 會載不進去，所有工具都會壞。
  - ROG 安裝：舊版 v1.0.11 在 Program Files 沒動（要系統管理員權限），備份在 `%LOCALAPPDATA%\QuickToolsPro_backup_v1.0.11_20261205`。新版裝成測試面板 `%APPDATA%\Adobe\CEP\extensions\com.xcmotion.quicktoolpro.dev`（選單「Quick Tool Pro 2.0 (dev)」，只有那份的 manifest 改了 ID）。改程式後要再複製一次過去。
- **下一步：** 等使用者決定要不要再加工具，然後更新 README 的功能清單、改版本號，再問要不要合併 main 和發版。
- **發版：** Windows 用 Inno Setup 做 `QuickToolsPro-Setup.exe`，Mac 打包成 `QuickToolsPro-Mac.tar.gz`，兩個都上傳到 GitHub Release。安裝檔不要 commit 進 repo。
- **已知小問題：** `jsx/jsx/` 是一份沒在用的舊重複檔，還沒刪。`js/main.js` 開頭用 `$.evalFile` 再載一次 JSX，但這檔有中文字，這樣讀會出錯（面板靠 manifest 的 ScriptPath 載入，所以不影響使用），之後可以拿掉那行。README 的功能清單還是舊的。
- **以後：** 要收費上架的話，還缺授權機制和販售平台，等使用者決定。

（285K 建立，refs xyproai-bot/ops#4；12/05 ROG 更新）
