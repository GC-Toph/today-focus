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

        