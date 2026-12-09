
        // ==========================================
        // 1. 小贴士 (Tips) 轮播系统
        // ==========================================
        const tipsArray = [
            "尝试将屏幕或平板电脑放置在眼睛平视的高度，甚至稍微高一点。当我们的眼睛向上看时，会产生一种高度警觉和专注的状态。",
            "大脑 Ultradian Cycles：每90分钟，我们就会从非常警觉的状态转换到不那么警觉的状态，然后再回到警觉。跟随番茄钟合理安排工作和休息至关重要。",
            "参与注意力、认知和记忆的大脑区域在有背景低水平白噪音时会更活跃，大脑中与多巴胺释放相关的区域也会被激活。",
            "把最困难的任务放在一天中认知资源最高的时间段（对大多数人是起床后2–4小时）。匹配‘生物节律’比硬逼自己随时高效有效得多。",
            "单一任务原则：一次只做一件事。切换任务会产生注意力残渣。",
            "在开始重要任务前，内心模拟一遍该任务的流程会显著降低启动难度。",
            "把手机放在另一个房间，或至少放到视线以外。并关闭IM（即时通讯）软件。"
        ];
        
        // 随机初始化一条提示
        let currentTipIndex = Math.floor(Math.random() * tipsArray.length);
        const tipTextEl = document.getElementById('tipText');

        function updateTip() {
            tipTextEl.textContent = tipsArray[currentTipIndex];
            currentTipIndex = (currentTipIndex + 1) % tipsArray.length;
        }
        updateTip();

        // ==========================================
        // 2. Web Audio API 音频系统 (噪音 + 双耳节拍 + 钟声)
        // ==========================================
        let audioCtx;
        let noiseNode;
        let gainNode;
        
        // 双耳节拍相关变量
        let oscL, oscR, binauralGain;

        

        async function initAudio() {
            if (audioCtx) { await audioCtx.resume(); return; } 
            audioCtx = new (window.AudioContext || window.webkitAudioContext)();
            
            await audioCtx.audioWorklet.addModule("noise.js");
            
            noiseNode = new AudioWorkletNode(audioCtx, 'noise-processor');
            gainNode = audioCtx.createGain();
            
            noiseNode.connect(gainNode);
            gainNode.connect(audioCtx.destination);
            
            updateVolume();
            applyNoiseSettings();
        }

        // ==========================================
        // 开启/关闭双耳节拍 (40Hz)
        // ==========================================
        function startBinaural() {
            if (oscL) return; // 如果已经启动则忽略

            // 创建左右两个发声器
            oscL = audioCtx.createOscillator();
            oscR = audioCtx.createOscillator();
            
            // 使用 ChannelMergerNode 将两个声音分别强制分配到左(0)右(1)声道
            const merger = audioCtx.createChannelMerger(2);

            oscL.type = 'sine';
            oscR.type = 'sine';
            
            // 基础频率240Hz(左耳)，280Hz(右耳) 40Hz 的差值节拍
            oscL.frequency.value = 240; 
            oscR.frequency.value = 280; 

            oscL.connect(merger, 0, 0); // 左发声器 -> 混合器左输入
            oscR.connect(merger, 0, 1); // 右发声器 -> 混合器右输入

            binauralGain = audioCtx.createGain();
            binauralGain.gain.value = 2; 

            merger.connect(binauralGain);
            // 接入主音量控制节点，使其受底部滑块控制
            binauralGain.connect(gainNode); 

            oscL.start();
            oscR.start();
        }

        function stopBinaural() {
            if (oscL) {
                oscL.stop();
                oscR.stop();
                oscL.disconnect();
                oscR.disconnect();
                binauralGain.disconnect();
                oscL = null;
                oscR = null;
            }
        }

        // 应用音频设置：统筹噪音和双耳节拍
        function applyNoiseSettings() {
            if (!audioCtx) return;
            
            const type = noiseSelect.value;
            const shouldPlay = isRunning && isWorkPhase;

            if (shouldPlay) {
                if (type === 'binaural') {
                    // 关闭白噪音/粉红噪音
                    if (noiseNode) noiseNode.port.postMessage('none');
                    // 启动双耳节拍
                    startBinaural();
                } else {
                    // 关闭双耳节拍
                    stopBinaural();
                    // 启动白噪音/粉红噪音
                    if (noiseNode) noiseNode.port.postMessage(type);
                }
            } else {
                // 暂停/休息时，全部静音
                stopBinaural();
                if (noiseNode) noiseNode.port.postMessage('none');
            }
        }

        function updateVolume() {
            if (gainNode) {
                // 指数音量曲线更贴合人耳听觉
                const fraction = parseFloat(volumeSlider.value);
                gainNode.gain.value = fraction * fraction; 
            }
        }

        // 纯代码合成三声提示钟声
        function playChime() {
            if (!audioCtx) return;
            const now = audioCtx.currentTime;
            
            for (let i = 0; i < 3; i++) {
                const startTime = now + (i * 0.9);
                const osc = audioCtx.createOscillator();
                const chimeGain = audioCtx.createGain();
                
                osc.type = 'sine';
                osc.frequency.setValueAtTime(659.25, startTime); 
                
                chimeGain.gain.setValueAtTime(0, startTime);
                chimeGain.gain.linearRampToValueAtTime(0.7, startTime + 0.02);
                chimeGain.gain.exponentialRampToValueAtTime(0.001, startTime + 2.0);
                
                osc.connect(chimeGain);
                chimeGain.connect(audioCtx.destination); // 直接连主轨，不受背景音量影响
                
                osc.start(startTime);
                osc.stop(startTime + 2.5);
            }
        }

        const $=id=>document.getElementById(id);const workInput=$('workTime'),breakInput=$('breakTime'),cyclesInput=$('totalCycles'),noiseSelect=$('noiseSelect'),volumeSlider=$('volumeSlider');let isRunning=false,isWorkPhase=true,lastSeq=-1;
const format=n=>{n=Math.max(0,Math.ceil(n));return String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0')};
function renderTimer(s){isRunning=s.mode==='work'&&!!s.seen;isWorkPhase=s.mode==='work';$('timerDisplay').textContent=format(s.left);$('statusText').textContent=({ready:'准备就绪',work:s.seen?'专注工作中':'等待活动（已暂停）',break:'休息时间',paused:'已暂停',done:'当前计时结束，请选择下一日程'})[s.mode];$('cycleDisplay').textContent=`当前循环: ${s.cycle} / ${s.cycles}`;document.body.className=s.mode==='work'?'work-phase':s.mode==='break'?'break-phase':'';$('stats').textContent=`今日屏幕活动 ${format(s.total)} · 专注 ${format(s.focus)} · 完成 ${s.completed} 轮`;$('startBtn').disabled=['work','break'].includes(s.mode);$('pauseBtn').disabled=!['work','break'].includes(s.mode);if(lastSeq!==s.seq){if(lastSeq>=0)updateTip();lastSeq=s.seq;} }
function settings(s){workInput.value=s.work;breakInput.value=s.rest;cyclesInput.value=s.cycles;noiseSelect.value=s.noise;volumeSlider.value=s.volume;$('auto').checked=s.auto;$('threshold').value=s.threshold;}
function bind(send){for(const [id,type] of [['startBtn','start'],['pauseBtn','pause'],['resetBtn','reset'],['skip','skip']])$(id).onclick=()=>send({type});for(const el of [workInput,breakInput,cyclesInput,noiseSelect,volumeSlider,$('auto'),$('threshold')])el.onchange=()=>send({type:'settings',values:{work:Math.max(1,+workInput.value||25),rest:Math.max(1,+breakInput.value||5),cycles:Math.max(1,+cyclesInput.value||3),threshold:Math.min(60,Math.max(1,+$('threshold').value||10)),noise:noiseSelect.value,volume:+volumeSlider.value,auto:$('auto').checked}});}
const send=m=>chrome.runtime.sendMessage({target:'worker',...m});bind(send);send({type:'get'}).then(s=>{settings(s);renderTimer(s)});setInterval(()=>send({type:'get'}).then(renderTimer).catch(()=>{}),1000);$('hint').textContent='浏览器退出后无法继续监测；首次使用请点击开始。';
window.focusSend=send;
