# HANDOFF：Quick Tools Pro

- **是什麼：** After Effects 的 CEP 擴充面板。這個 repo 是公開的，客人從 GitHub Release 下載安裝檔，所以不要放任何私人資料。
- **現況：** `main` 停在 v1.0.11（Release 也是 v1.0.11）。本機開發用的安裝腳本在 `wip/285k-uncommitted` 分支。
- **進行中：** `wip/layout-redesign`（ROG）。面板改成小卡片排版，刪掉維護者用不到的工具，Wiggle 改成直接在面板上調。
  - 留下的工具：Ease 拉桿、錨點九宮格＋Set Null、Wiggle、Stagger＋Align Time、Time Remap、Loop Keys、Comp Setter（勾選才改寬、高、FPS、長度）、Audio、Snap、Waveform、專案工具（Relink／Sort／Collect／Reduce／Stats／Find & Replace／Trim Comp／Crop Comp／Precompose Each＋一顆寬的 PURGE）、顯示工具名稱（預設開）。
  - **Audio 卡（仿 Universal Audio）：** Push＝在放音樂的 comp 選好聲音圖層，推進每個會播到它的巢狀 comp；Refresh 重推（推的紀錄存在專案的「QTP Audio Guides」資料夾註解）；Delete 全刪。Add Here＝在預合成裡把上層的聲音拉進來；Remove 刪掉。每個 comp 最上面放一個上鎖、黃色的 guide layer（不會算圖），裡面是「[Audio] 名稱」guide comp，含聲音和畫面上的波形條（Audio Waveform 效果，播放頭在中間）。齒輪可設波形條開關、上／下、高度%、透明度%、顯示秒數。同一個 comp 用在多處時標橘色，以選取的那個為準。拉長、倒轉、時間重映射都會對好。
  - **Snap 卡：** 一鍵存當下畫面 PNG，不跳視窗。檔名預設 comp 名＋影格，同名自動加 _2；存到專案旁的 Snapshots（沒存檔就存桌面 QTP Snapshots）或自選資料夾；可勾匯入專案、加進 comp；有開資料夾按鈕。Alpha 勾選（預設）＝保留透明；取消＝存成不透明 PNG，和 AE 畫面一樣（透明處是 comp 背景色）。AE 的 saveFrameToPng 存出的顏色已經混了 comp 背景色，連半透明處也是，柔邊會帶一圈背景色；所以存完後面板用 client/pngflat.js 改寫（同樣色深）：勾 Alpha 時把背景色扣掉，變成乾淨的 straight alpha；不勾時直接拿掉 alpha。看起來已經是 straight alpha 的檔不扣，拿掉 alpha 時才混背景色。
  - **Waveform 卡（client/wave.js）：** 顯示開著的 comp 和它上層所有 comp 的聲音，照時間對好畫在面板上。左鍵拖曳＝聽聲音並移動 AE 播放頭；Alt＋滾輪縮放；中鍵拖曳平移；滑鼠移到卡片上時才去問 AE 現在的 comp 和播放頭（換了 comp 會重讀），旁邊按鈕可手動重讀。12/05 改：原本每 0.2 秒問一次 AE，使用者發現 AE 每做一個動作都在轉圈圈；現在閒置時完全不問（瀏覽器假 AE 測：閒置 5 秒原本 25 次、現在 0 次）。聲音檔用 Node fs 讀、WebAudio 解碼，AIFF 等瀏覽器不支援的格式會顯示讀不到。
  - **Crop Comp（12/06，使用者要的「只要 crop composition」，參考 Auto Crop 3 的核心功能、沒照抄）：** 依看得到的像素裁（alpha > 0，半透明也算），圖層本身透明的部分也會切掉。普通按＝只看播放頭這一格（使用者：「只看播放頭這一格」「我沒選東西就是想要這個當下的素材，當作我的整個comp的尺寸」），Alt+按＝整段時間平均取最多 40 格的聯集。沒選圖層＝裁開著的 comp；有選圖層＝只裁選到的預合成圖層的來源 comp（時間用 sourceTime），不是預合成的略過、最後提醒（使用者：「不要，只裁預合成」）。流程：JSX `qtpCropPrepare` 用 saveFrameToPng 把畫面存到暫存資料夾（非同步，腳本回傳後檔案才出現）→ 面板用 client/pngflat.js 的 `alphaBoxFile` 讀 alpha 範圍（PNG 比 comp 小時按比例換算）→ 刪暫存 → JSX `qtpCropApply` 在一個 undo 裡裁全部。沒有 saveFrameToPng 的舊 AE 改用圖層框（sourceRectAtTime＋2D 變形）。裁完把沒有父層的圖層位置移回去，畫面不動；用到這個 comp 的外層 comp：AE 改 comp 大小時會自己按比例縮放那些圖層的錨點、遮罩、效果點，所以先記下原值，改完再寫回「原值減位移」，子圖層位置一起補。只會變小，寬高取整數、能偶數就偶數。3D 圖層、用到 comp 寬高的表達式、外層錨點有表達式只跳提醒。AE 2027 的腳本裡文字和形狀圖層不算 `instanceof AVLayer`。測試：Node 測過面板流程（AE 晚寫或寫一半的檔、半解析度、空 comp）。舊的圖層框版 ROG 空專案實測過（外層最多差 1/255）。**alpha 版（6acc3cb）還沒在 AE 實測**：空專案測試腳本在 ROG scratchpad（ac1.jsx → ac_node.js → ac2.jsx → ac_check.py → ac3.jsx），要使用者開空專案才能跑；要確認 saveFrameToPng 會不會算到 guide 圖層、解析度 1/2 時的 PNG 大小。
  - 按鈕和切換鈕都改成同一套 24×24 白線＋紅色重點的 SVG 圖示（icons/img/btn_*.svg、seg_*.svg）。
  - 版面：窄面板 2 欄、480px 以上 3 欄、760px 以上 4 欄、260px 以下 1 欄；Waveform 永遠佔最下面一整排。Project / Comp 的按鈕一排放得下幾個就放幾個，其餘自動換行（12/06 使用者要的）。點卡片標題可以摺起來，會記住（localStorage `qtp_folded`）。
  - 主題色只留紅色。錨點固定用 Selection、不忽略遮罩。刪掉的工具只拿掉按鈕，JSX 函式還在，之後再清。
  - **AE 實測（12/05，ROG）：** AE 2025 使用者自己按過舊工具。腳本在空專案跑過：Wiggle、Loop Keys、Comp Setter、Stagger、Trim Comp、Precompose Each 全過；Snap 7 項全過；Audio 19 項全過（和真的巢狀用 sourceTime 比：一般、拉長 200%、倒轉誤差 0，時間重映射 1 格內；Refresh、Delete、橘色標籤、擋錯誤都過）；Waveform 的 JSX 19 項全過（同樣四種情況對時間、上層有 Add Here 不會重複算、最上層 comp 顯示自己的聲音、沒聲音給訊息、播放頭跳到整格、怪檔名 JSON 不壞）。Waveform 面板在瀏覽器用假資料測過畫面、拖曳、縮放、平移。
  - **Push 當機修正（12/05）：** 使用者在「開場-4」按 Push 讓 AE 2027 當機（AE 內部堆疊溢位）。原因是經過長的時間重映射預合成（Pre-comp 2，214 秒）時，程式在時間重映射上一次打了約 6,400 個關鍵影格。現在只留需要的關鍵影格（誤差半格內，一般只有幾個），每次最多加 50 個；反推時間重映射改成內插，誤差從約 1 格降到 0.015 秒內。空專案用同樣結構測過不會當、時間誤差 0；之前的 Audio／Waveform 測試都還是過。之後使用者在開場-4（轉換副本、沒存檔）自己按 Push 成功：推進 71 個 comp（47 個橘色），每個參考圖層最多 3 個時間重映射關鍵影格（Pre-comp 2 只有 2 個，原本約 6,400 個）。
  - **還沒驗證：** 新的 Audio／Snap／Waveform 按鈕還沒在 AE 面板裡實際點過；拖曳時的聲音只在程式裡寫好，沒實際聽過；選資料夾視窗的樣子、開資料夾按鈕沒試過。Snap 的 Alpha 開關 12/05 已在 AE 2027 空專案的面板實際按過：不勾＝RGB 和 AE 畫面一樣（誤差 0），不勾＋匯入＋加進 comp 也正常；勾 Alpha 時同一畫面用藍、黑、白三種背景存，扣掉背景後顏色差不到 3（原本差到 153），面板實按的檔 50% 紅＝255,0,0。
  - ExtendScript 的正規式裡，字元集合 `[...]` 中的 `/` 一定要跳脫，不然整份 JSX 會載不進去，所有工具都會壞。
  - **每台電腦裝新版（自己用，不發版、不影響客人）：** 使用者 12/05 決定四台都叫「Quick Tool Pro 2.1」，不要 dev。Windows 雙擊 `Install-2.1.bat`；Mac 雙擊 `Install-2.1-Mac.command`（被擋就右鍵→打開）。裝到目前使用者的 CEP 資料夾 `com.xcmotion.quicktoolpro.v21`（ID 同名、port 8090），不用系統管理員；會先刪掉舊的 dev 安裝和其他帶 v21 ID 的資料夾，正式版 2.0 不動；會打開 PlayerDebugMode（CSXS 9–30）。更新＝`git pull` 後再雙擊一次。沒有 repo 的電腦用雲端硬碟上的安裝包（位置寫在現況板），那是某一版的快照，舊了就重做。使用者想刪掉各台的正式版 2.0：放在 Program Files／系統資料夾的要系統管理員，請使用者自己搬。
  - ROG 安裝：舊版 v1.0.11 在 Program Files 沒動（要系統管理員權限），備份在 `%LOCALAPPDATA%\QuickToolsPro_backup_v1.0.11_20261205`。新版用 Install-2.1 裝在 `%APPDATA%\Adobe\CEP\extensions\com.xcmotion.quicktoolpro.v21`。改程式後再跑一次 Install-2.1（或把檔案複製過去）。
- **下一步：** 等使用者決定要不要再加工具，然後更新 README 的功能清單、改版本號，再問要不要合併 main 和發版。
- **發版：** Windows 用 Inno Setup 做 `QuickToolsPro-Setup.exe`，Mac 打包成 `QuickToolsPro-Mac.tar.gz`，兩個都上傳到 GitHub Release。安裝檔不要 commit 進 repo。
- **已知小問題：** `jsx/jsx/` 是一份沒在用的舊重複檔，還沒刪。`js/main.js` 開頭用 `$.evalFile` 再載一次 JSX，但這檔有中文字，這樣讀會出錯（面板靠 manifest 的 ScriptPath 載入，所以不影響使用），之後可以拿掉那行。README 的功能清單還是舊的。
- **以後：** 要收費上架的話，還缺授權機制和販售平台，等使用者決定。

（285K 建立，refs xyproai-bot/ops#4；12/05 ROG 更新：Audio、Snap、Waveform、圖示）
