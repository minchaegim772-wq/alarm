// Neon Time Studio - Main JavaScript Logic

document.addEventListener('DOMContentLoaded', () => {
  // Initialize Lucide Icons
  lucide.createIcons();

  // State Management
  let alarms = JSON.parse(localStorage.getItem('alarms')) || [];
  let activeTab = 'screen-alarms';
  let activeAlarmSound = null; // Currently ringing sound type
  let currentRingingAlarm = null; // Currently triggered alarm object
  
  // Timer State
  let timerInterval = null;
  let timerDuration = 0; // Total seconds
  let timerRemaining = 0; // Remaining seconds
  let timerIsRunning = false;

  // Stopwatch State
  let swInterval = null;
  let swStartTime = 0;
  let swElapsedTime = 0;
  let swIsRunning = false;
  let swLaps = [];

  // Audio Context (Lazy initialized)
  let audioCtx = null;
  let synthInterval = null;

  // Notification API Permission status helper
  updateNotiIcon();

  // --- TAB NAVIGATION SYSTEM ---
  const navItems = document.querySelectorAll('.nav-item');
  const screens = document.querySelectorAll('.screen');

  navItems.forEach(item => {
    item.addEventListener('click', () => {
      const target = item.getAttribute('data-target');
      
      // Update Nav Buttons
      navItems.forEach(nav => nav.classList.remove('active'));
      item.classList.add('active');

      // Update Screens
      screens.forEach(screen => {
        screen.classList.remove('active');
        if (screen.id === target) {
          screen.classList.add('active');
        }
      });
      
      activeTab = target;
    });
  });

  // --- DIGITAL REAL-TIME CLOCK ---
  const clockTime = document.getElementById('clock-time');
  const clockDate = document.getElementById('clock-date');

  function updateClock() {
    const now = new Date();
    
    // Format Time: HH:MM:SS
    const hrs = String(now.getHours()).padStart(2, '0');
    const mins = String(now.getMinutes()).padStart(2, '0');
    const secs = String(now.getSeconds()).padStart(2, '0');
    clockTime.textContent = `${hrs}:${mins}:${secs}`;

    // Format Date: YYYY년 MM월 DD일 요일
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const date = String(now.getDate()).padStart(2, '0');
    const days = ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'];
    const dayName = days[now.getDay()];
    clockDate.textContent = `${year}년 ${month}월 ${date}일 ${dayName}`;

    // Check Alarms every second
    checkAlarms(now);
  }
  
  setInterval(updateClock, 1000);
  updateClock(); // Initial run

  // --- ALARM CHECK ENGINE ---
  function checkAlarms(now) {
    // If an alarm is already ringing, skip checking
    if (currentRingingAlarm) return;

    const currentHour = now.getHours();
    const currentMin = now.getMinutes();
    const currentSec = now.getSeconds();
    const currentDay = now.getDay(); // 0 (Sun) to 6 (Sat)
    const todayDateStr = now.toDateString(); // Prevent double trigger within same minute

    alarms.forEach(alarm => {
      if (!alarm.active) return;
      
      // Convert alarm hour to 24h format for easier comparison
      let alarmHour24 = parseInt(alarm.hour);
      if (alarm.ampm === 'PM' && alarmHour24 !== 12) {
        alarmHour24 += 12;
      } else if (alarm.ampm === 'AM' && alarmHour24 === 12) {
        alarmHour24 = 0;
      }

      const matchTime = (alarmHour24 === currentHour && parseInt(alarm.minute) === currentMin && currentSec === 0);
      
      if (matchTime) {
        // Check Repeat Days
        const hasRepeat = alarm.repeatDays.length > 0;
        const dayMatches = alarm.repeatDays.includes(currentDay);

        // If repeat is set but today is not matching, don't trigger
        if (hasRepeat && !dayMatches) return;
        
        // Check if already triggered today (to prevent multi-triggering in same minute)
        if (alarm.lastTriggeredDate === todayDateStr) return;

        // Trigger the alarm
        triggerAlarm(alarm, now);
        
        // If not repeatable, turn it off after triggering
        if (!hasRepeat) {
          alarm.active = false;
        }
        
        alarm.lastTriggeredDate = todayDateStr;
        saveAlarms();
        renderAlarms();
      }
    });
  }

  // --- TRIGGER ALARM (RINGING STATE) ---
  const triggerOverlay = document.getElementById('trigger-overlay');
  const triggerLabel = document.getElementById('trigger-label');
  const triggerTimeDisplay = document.getElementById('trigger-time');
  const triggerDateStr = document.getElementById('trigger-date-str');
  const triggerSnoozeBtn = document.getElementById('trigger-snooze-btn');
  const triggerDismissBtn = document.getElementById('trigger-dismiss-btn');
  const triggerSnoozeMinSpan = document.getElementById('trigger-snooze-min');

  function triggerAlarm(alarm, timeObj) {
    currentRingingAlarm = alarm;
    
    // Fill overlay details
    triggerLabel.textContent = alarm.label || '알람!';
    triggerTimeDisplay.textContent = `${alarm.hour.padStart(2, '0')}:${alarm.minute.padStart(2, '0')} ${alarm.ampm}`;
    
    const days = ['일', '월', '화', '수', '목', '금', '토'];
    triggerDateStr.textContent = `${timeObj.getFullYear()}년 ${timeObj.getMonth()+1}월 ${timeObj.getDate()}일 (${days[timeObj.getDay()]})`;

    // Configure snooze text
    if (parseInt(alarm.snoozeInterval) > 0) {
      triggerSnoozeBtn.style.display = 'flex';
      triggerSnoozeMinSpan.textContent = alarm.snoozeInterval;
    } else {
      triggerSnoozeBtn.style.display = 'none';
    }

    // Show Alarm Screen Overlay
    triggerOverlay.classList.add('active');

    // Play Sound & Vibrate/Flash
    playRingtone(alarm.sound);

    // Push Desktop Notification
    sendSystemNotification(alarm.label || '알람이 울립니다!', `${alarm.hour}:${alarm.minute} ${alarm.ampm}`);
  }

  // Dismiss Alarm Action
  triggerDismissBtn.addEventListener('click', () => {
    stopRingtone();
    triggerOverlay.classList.remove('active');
    currentRingingAlarm = null;
  });

  // Snooze Alarm Action
  triggerSnoozeBtn.addEventListener('click', () => {
    if (!currentRingingAlarm) return;
    
    const snoozeMinutes = parseInt(currentRingingAlarm.snoozeInterval);
    if (snoozeMinutes > 0) {
      // Calculate Snooze target time
      const now = new Date();
      const snoozeTime = new Date(now.getTime() + snoozeMinutes * 60000);
      
      let hr = snoozeTime.getHours();
      let min = snoozeTime.getMinutes();
      let ampm = 'AM';

      if (hr >= 12) {
        ampm = 'PM';
        if (hr > 12) hr -= 12;
      } else if (hr === 0) {
        hr = 12;
      }

      // Create temporary snooze alarm
      const snoozeAlarm = {
        id: 'snooze_' + Date.now(),
        hour: String(hr),
        minute: String(min),
        ampm: ampm,
        label: `[스누즈] ${currentRingingAlarm.label || '알람'}`,
        repeatDays: [],
        sound: currentRingingAlarm.sound,
        snoozeInterval: '0', // No snooze on nested snooze
        active: true,
        lastTriggeredDate: ''
      };

      alarms.push(snoozeAlarm);
      saveAlarms();
      renderAlarms();
      
      // Auto-clean up snooze alarm after 2 hours
      setTimeout(() => {
        alarms = alarms.filter(a => a.id !== snoozeAlarm.id);
        saveAlarms();
        renderAlarms();
      }, 7200000);
    }

    stopRingtone();
    triggerOverlay.classList.remove('active');
    currentRingingAlarm = null;
  });

  // --- AUDIO SYNTHESIZER ENGINE (Web Audio API) ---
  function initAudio() {
    if (!audioCtx) {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume();
    }
  }

  function playRingtone(type) {
    initAudio();
    stopRingtone();

    activeAlarmSound = type;
    
    if (type === 'classic') {
      // Classic Pulsating Beep: 880Hz, 150ms length, every 1 second
      synthInterval = setInterval(() => playBeep(880, 0.15, 'square'), 1000);
    } else if (type === 'digital') {
      // Sci-Fi Arpeggio
      synthInterval = setInterval(() => {
        playBeep(523.25, 0.1, 'sine'); // C5
        setTimeout(() => playBeep(659.25, 0.1, 'sine'), 120); // E5
        setTimeout(() => playBeep(783.99, 0.1, 'sine'), 240); // G5
        setTimeout(() => playBeep(1046.50, 0.25, 'sine'), 360); // C6
      }, 1000);
    } else if (type === 'ambient') {
      // Gentle Pentatonic Chime
      synthInterval = setInterval(() => {
        playChime(329.63, 1.2); // E4
        setTimeout(() => playChime(392.00, 1.2), 300); // G4
        setTimeout(() => playChime(440.00, 1.2), 600); // A4
        setTimeout(() => playChime(523.25, 1.5), 900); // C5
      }, 2500);
    } else if (type === 'alarm-clock') {
      // Mechanical Twin-Bell Tremolo
      synthInterval = setInterval(() => {
        // Play twin frequencies rapidly to create metal clanging friction
        playTwinBell(440, 445, 0.35);
      }, 500);
    }
  }

  function stopRingtone() {
    if (synthInterval) {
      clearInterval(synthInterval);
      synthInterval = null;
    }
    activeAlarmSound = null;
  }

  // Synthesizer Primitives
  function playBeep(frequency, duration, type = 'sine') {
    if (!audioCtx) return;
    try {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      
      osc.type = type;
      osc.frequency.setValueAtTime(frequency, audioCtx.currentTime);
      
      gain.gain.setValueAtTime(0.2, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
      
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      
      osc.start();
      osc.stop(audioCtx.currentTime + duration);
    } catch (e) {
      console.error("오디오 합성 중 오류:", e);
    }
  }

  function playChime(frequency, duration) {
    if (!audioCtx) return;
    try {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      
      osc.type = 'sine';
      osc.frequency.setValueAtTime(frequency, audioCtx.currentTime);
      
      // Slow release/fade for bell/chime vibe
      gain.gain.setValueAtTime(0.15, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + duration);
      
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      
      osc.start();
      osc.stop(audioCtx.currentTime + duration);
    } catch (e) {
      console.error(e);
    }
  }

  function playTwinBell(f1, f2, duration) {
    if (!audioCtx) return;
    try {
      const osc1 = audioCtx.createOscillator();
      const osc2 = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      
      osc1.type = 'triangle';
      osc1.frequency.setValueAtTime(f1, audioCtx.currentTime);
      
      osc2.type = 'square';
      osc2.frequency.setValueAtTime(f2, audioCtx.currentTime);
      
      gain.gain.setValueAtTime(0.15, audioCtx.currentTime);
      gain.gain.linearRampToValueAtTime(0.01, audioCtx.currentTime + duration);
      
      osc1.connect(gain);
      osc2.connect(gain);
      gain.connect(audioCtx.destination);
      
      osc1.start();
      osc2.start();
      osc1.stop(audioCtx.currentTime + duration);
      osc2.stop(audioCtx.currentTime + duration);
    } catch (e) {
      console.error(e);
    }
  }

  // --- NOTIFICATION MANAGER (HTML5 System notification) ---
  const notiBtn = document.getElementById('noti-permission-btn');

  function updateNotiIcon() {
    if (!("Notification" in window)) {
      notiBtn.style.display = 'none';
      return;
    }
    
    if (Notification.permission === 'granted') {
      notiBtn.innerHTML = '<i data-lucide="bell"></i>';
      notiBtn.classList.add('granted');
      notiBtn.setAttribute('title', '알림이 설정되었습니다');
    } else if (Notification.permission === 'denied') {
      notiBtn.innerHTML = '<i data-lucide="bell-off"></i>';
      notiBtn.classList.remove('granted');
      notiBtn.setAttribute('title', '알림 권한이 차단됨');
    } else {
      notiBtn.innerHTML = '<i data-lucide="bell-ring"></i>';
      notiBtn.classList.remove('granted');
      notiBtn.setAttribute('title', '알림 권한 필요 (클릭 시 요청)');
    }
    lucide.createIcons();
  }

  notiBtn.addEventListener('click', () => {
    initAudio(); // Initialize audio on user interaction
    if (!("Notification" in window)) {
      alert("이 브라우저는 데스크톱 알림을 지원하지 않습니다.");
      return;
    }

    Notification.requestPermission().then(permission => {
      updateNotiIcon();
      if (permission === 'granted') {
        new Notification("알림 권한 완료", {
          body: "알람이 울릴 때 윈도우 알림을 제공합니다.",
          icon: "https://unpkg.com/lucide-static@0.263.0/icons/bell.png"
        });
      }
    });
  });

  function sendSystemNotification(title, message) {
    if (Notification.permission === 'granted') {
      const notification = new Notification(title, {
        body: message,
        requireInteraction: true,
        silent: true // Web Audio API synth is playing, so prevent browser beep double layer
      });

      notification.onclick = () => {
        window.focus();
        notification.close();
      };
    }
  }

  // --- ALARM CRUD / DATA MANAGEMENT ---
  const alarmList = document.getElementById('alarm-list');
  const alarmModal = document.getElementById('alarm-modal');
  const alarmForm = document.getElementById('alarm-form');
  const openAddModalBtn = document.getElementById('open-add-modal-btn');
  const closeModalBtn = document.getElementById('close-modal-btn');
  const cancelModalBtn = document.getElementById('cancel-modal-btn');
  const modalTitle = document.getElementById('modal-title');
  
  // Modal Fields
  const editAlarmId = document.getElementById('edit-alarm-id');
  const alarmHr = document.getElementById('alarm-hr');
  const alarmMin = document.getElementById('alarm-min');
  const ampmBtn = document.getElementById('ampm-btn');
  const alarmLabel = document.getElementById('alarm-label');
  const alarmSound = document.getElementById('alarm-sound');
  const alarmSnooze = document.getElementById('alarm-snooze');
  const dayButtons = document.querySelectorAll('.day-btn');

  let selectedDays = [];
  let currentAMPM = 'AM';

  // Toggle AM/PM Button
  ampmBtn.addEventListener('click', () => {
    currentAMPM = (currentAMPM === 'AM') ? 'PM' : 'AM';
    ampmBtn.textContent = (currentAMPM === 'AM') ? '오전' : '오후';
    ampmBtn.classList.toggle('active', currentAMPM === 'PM');
  });

  // Weekday multi-selection
  dayButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      const day = parseInt(btn.getAttribute('data-day'));
      btn.classList.toggle('active');
      
      if (selectedDays.includes(day)) {
        selectedDays = selectedDays.filter(d => d !== day);
      } else {
        selectedDays.push(day);
      }
    });
  });

  // Open Modal to Add Alarm
  openAddModalBtn.addEventListener('click', () => {
    initAudio();
    modalTitle.textContent = "새 알람 추가";
    editAlarmId.value = "";
    
    // Set default fields
    const now = new Date();
    let hr = now.getHours();
    const min = String(now.getMinutes()).padStart(2, '0');
    
    currentAMPM = (hr >= 12) ? 'PM' : 'AM';
    if (hr > 12) hr -= 12;
    if (hr === 0) hr = 12;

    alarmHr.value = hr;
    alarmMin.value = min;
    ampmBtn.textContent = (currentAMPM === 'AM') ? '오전' : '오후';
    ampmBtn.classList.toggle('active', currentAMPM === 'PM');
    
    alarmLabel.value = "";
    alarmSound.value = "classic";
    alarmSnooze.value = "5";
    
    // Clear days selection
    selectedDays = [];
    dayButtons.forEach(btn => btn.classList.remove('active'));

    alarmModal.classList.add('active');
  });

  // Close Modal Actions
  function closeModal() {
    alarmModal.classList.remove('active');
  }
  closeModalBtn.addEventListener('click', closeModal);
  cancelModalBtn.addEventListener('click', closeModal);

  // Form Submit (Add/Edit Alarm)
  alarmForm.addEventListener('submit', (e) => {
    e.preventDefault();

    let hrVal = parseInt(alarmHr.value);
    let minVal = parseInt(alarmMin.value);

    // Validate inputs
    if (isNaN(hrVal) || hrVal < 1 || hrVal > 12) {
      alert("시간은 1에서 12 사이의 값이어야 합니다.");
      return;
    }
    if (isNaN(minVal) || minVal < 0 || minVal > 59) {
      alert("분은 0에서 59 사이의 값이어야 합니다.");
      return;
    }

    const alarmData = {
      id: editAlarmId.value || 'alarm_' + Date.now(),
      hour: String(hrVal),
      minute: String(minVal).padStart(2, '0'),
      ampm: currentAMPM,
      label: alarmLabel.value.trim(),
      repeatDays: [...selectedDays].sort(),
      sound: alarmSound.value,
      snoozeInterval: alarmSnooze.value,
      active: true,
      lastTriggeredDate: ''
    };

    if (editAlarmId.value) {
      // Edit mode
      alarms = alarms.map(a => a.id === editAlarmId.value ? alarmData : a);
    } else {
      // Add mode
      alarms.push(alarmData);
    }

    saveAlarms();
    renderAlarms();
    closeModal();
  });

  function saveAlarms() {
    localStorage.setItem('alarms', JSON.stringify(alarms));
  }

  function renderAlarms() {
    alarmList.innerHTML = '';
    
    // Filter out temporary snooze alarms for rendering to keep clean
    const renderableAlarms = alarms.filter(a => !a.id.startsWith('snooze_'));

    if (renderableAlarms.length === 0) {
      alarmList.innerHTML = `
        <div class="empty-state">
          <i data-lucide="alarm-clock-off"></i>
          <p>설정된 알람이 없습니다.</p>
        </div>`;
      lucide.createIcons();
      return;
    }

    // Sort alarms: AM first, then PM, then by hour/minute
    renderableAlarms.sort((a, b) => {
      const a24 = get24Hour(a.hour, a.ampm);
      const b24 = get24Hour(b.hour, b.ampm);
      if (a24 !== b24) return a24 - b24;
      return parseInt(a.minute) - parseInt(b.minute);
    });

    renderableAlarms.forEach(alarm => {
      const alarmCard = document.createElement('div');
      alarmCard.className = `alarm-item ${alarm.active ? 'active' : ''}`;
      
      const dayNames = ['일', '월', '화', '수', '목', '금', '토'];
      const daysBadges = dayNames.map((name, idx) => {
        const isActive = alarm.repeatDays.includes(idx);
        return `<span class="day-badge ${isActive ? 'active' : ''}">${name}</span>`;
      }).join('');

      alarmCard.innerHTML = `
        <div class="alarm-info">
          <div class="alarm-item-time">
            ${alarm.hour.padStart(2, '0')}:${alarm.minute} <span style="font-size:0.9rem; font-weight:500;">${alarm.ampm === 'AM'?'오전':'오후'}</span>
          </div>
          ${alarm.label ? `<span class="alarm-item-label">${alarm.label}</span>` : ''}
          <div class="alarm-item-days">
            ${alarm.repeatDays.length === 0 ? '<span class="day-badge">한번 울림</span>' : daysBadges}
          </div>
        </div>
        <div class="alarm-action-group">
          <label class="switch">
            <input type="checkbox" class="toggle-active-btn" data-id="${alarm.id}" ${alarm.active ? 'checked' : ''}>
            <span class="slider"></span>
          </label>
          <button class="icon-btn danger-btn delete-alarm-btn" data-id="${alarm.id}">
            <i data-lucide="trash-2"></i>
          </button>
        </div>
      `;

      // Card click opens edit (except switch/delete click)
      alarmCard.addEventListener('click', (e) => {
        if (e.target.closest('.switch') || e.target.closest('.delete-alarm-btn')) return;
        openEditModal(alarm);
      });

      alarmList.appendChild(alarmCard);
    });

    // Bind item actions
    document.querySelectorAll('.toggle-active-btn').forEach(box => {
      box.addEventListener('change', (e) => {
        const id = e.target.getAttribute('data-id');
        const isActive = e.target.checked;
        
        alarms = alarms.map(a => {
          if (a.id === id) {
            return { ...a, active: isActive, lastTriggeredDate: '' };
          }
          return a;
        });
        saveAlarms();
        renderAlarms();
      });
    });

    document.querySelectorAll('.delete-alarm-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const id = btn.getAttribute('data-id');
        alarms = alarms.filter(a => a.id !== id);
        saveAlarms();
        renderAlarms();
      });
    });

    lucide.createIcons();
  }

  function openEditModal(alarm) {
    initAudio();
    modalTitle.textContent = "알람 편집";
    editAlarmId.value = alarm.id;
    alarmHr.value = alarm.hour;
    alarmMin.value = alarm.minute;
    
    currentAMPM = alarm.ampm;
    ampmBtn.textContent = (currentAMPM === 'AM') ? '오전' : '오후';
    ampmBtn.classList.toggle('active', currentAMPM === 'PM');

    alarmLabel.value = alarm.label || '';
    alarmSound.value = alarm.sound;
    alarmSnooze.value = alarm.snoozeInterval;

    selectedDays = [...alarm.repeatDays];
    dayButtons.forEach(btn => {
      const day = parseInt(btn.getAttribute('data-day'));
      btn.classList.toggle('active', selectedDays.includes(day));
    });

    alarmModal.classList.add('active');
  }

  function get24Hour(hour, ampm) {
    let h = parseInt(hour);
    if (ampm === 'PM' && h !== 12) h += 12;
    if (ampm === 'AM' && h === 12) h = 0;
    return h;
  }

  renderAlarms(); // Initial alarms render

  // --- TIMER LOGIC ---
  const timerSetupView = document.getElementById('timer-setup');
  const timerDisplay = document.getElementById('timer-time');
  const timerProgressBar = document.getElementById('timer-progress-bar');
  const timerStartBtn = document.getElementById('timer-start-btn');
  const timerResetBtn = document.getElementById('timer-reset-btn');
  
  const timerHrIn = document.getElementById('timer-hr');
  const timerMinIn = document.getElementById('timer-min');
  const timerSecIn = document.getElementById('timer-sec');

  timerStartBtn.addEventListener('click', () => {
    initAudio();
    if (timerIsRunning) {
      // Pause
      pauseTimer();
    } else {
      // Start
      startTimer();
    }
  });

  timerResetBtn.addEventListener('click', () => {
    resetTimer();
  });

  function startTimer() {
    if (timerRemaining <= 0) {
      // Read time from input
      const hr = parseInt(timerHrIn.value) || 0;
      const min = parseInt(timerMinIn.value) || 0;
      const sec = parseInt(timerSecIn.value) || 0;
      
      timerDuration = (hr * 3600) + (min * 60) + sec;
      timerRemaining = timerDuration;
      
      if (timerDuration <= 0) {
        alert("시간을 1초 이상 설정해 주세요.");
        return;
      }
    }

    timerIsRunning = true;
    timerStartBtn.textContent = "일시정지";
    timerStartBtn.classList.remove('primary-btn');
    timerStartBtn.classList.add('secondary-btn');
    timerResetBtn.disabled = false;
    timerSetupView.style.opacity = '0.3';
    timerSetupView.style.pointerEvents = 'none';

    // SVG circle circumference is 283
    updateTimerUI();

    timerInterval = setInterval(() => {
      timerRemaining--;
      updateTimerUI();

      if (timerRemaining <= 0) {
        clearInterval(timerInterval);
        timerIsRunning = false;
        
        // Timer Finished trigger sound & alert
        playRingtone('classic');
        sendSystemNotification("타이머 종료!", "설정한 시간이 모두 경과했습니다.");
        alert("타이머가 완료되었습니다!");
        stopRingtone();
        
        resetTimer();
      }
    }, 1000);
  }

  function pauseTimer() {
    clearInterval(timerInterval);
    timerIsRunning = false;
    timerStartBtn.textContent = "재개";
    timerStartBtn.classList.remove('secondary-btn');
    timerStartBtn.classList.add('primary-btn');
  }

  function resetTimer() {
    clearInterval(timerInterval);
    timerIsRunning = false;
    timerRemaining = 0;
    timerDuration = 0;
    
    // UI state reset
    timerStartBtn.textContent = "시작";
    timerStartBtn.classList.remove('secondary-btn');
    timerStartBtn.classList.add('primary-btn');
    timerResetBtn.disabled = true;
    timerSetupView.style.opacity = '1';
    timerSetupView.style.pointerEvents = 'all';

    timerDisplay.textContent = "00:00:00";
    timerProgressBar.style.strokeDashoffset = 0;
  }

  function updateTimerUI() {
    const hr = Math.floor(timerRemaining / 3600);
    const min = Math.floor((timerRemaining % 3600) / 60);
    const sec = timerRemaining % 60;
    
    timerDisplay.textContent = `${String(hr).padStart(2, '0')}:${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
    
    // Circle offset mapping
    if (timerDuration > 0) {
      const percentage = timerRemaining / timerDuration;
      const offset = 283 - (percentage * 283);
      timerProgressBar.style.strokeDashoffset = offset;
    } else {
      timerProgressBar.style.strokeDashoffset = 0;
    }
  }

  // --- STOPWATCH LOGIC ---
  const swMainTime = document.getElementById('sw-main-time');
  const swMsTime = document.getElementById('sw-ms-time');
  const swStartBtn = document.getElementById('sw-start-btn');
  const swLapBtn = document.getElementById('sw-lap-btn');
  const lapList = document.getElementById('lap-list');

  swStartBtn.addEventListener('click', () => {
    initAudio();
    if (swIsRunning) {
      pauseStopwatch();
    } else {
      startStopwatch();
    }
  });

  swLapBtn.addEventListener('click', () => {
    if (swIsRunning) {
      recordLap();
    } else {
      resetStopwatch();
    }
  });

  function startStopwatch() {
    swIsRunning = true;
    swStartTime = Date.now() - swElapsedTime;
    swStartBtn.textContent = "일시정지";
    swStartBtn.classList.remove('primary-btn');
    swStartBtn.classList.add('secondary-btn');
    swLapBtn.textContent = "랩타임";
    swLapBtn.disabled = false;

    swInterval = setInterval(updateStopwatch, 10); // 10ms poll
  }

  function pauseStopwatch() {
    clearInterval(swInterval);
    swIsRunning = false;
    swStartBtn.textContent = "재개";
    swStartBtn.classList.remove('secondary-btn');
    swStartBtn.classList.add('primary-btn');
    swLapBtn.textContent = "초기화";
  }

  function resetStopwatch() {
    clearInterval(swInterval);
    swIsRunning = false;
    swElapsedTime = 0;
    swLaps = [];
    
    swStartBtn.textContent = "시작";
    swStartBtn.classList.remove('secondary-btn');
    swStartBtn.classList.add('primary-btn');
    swLapBtn.textContent = "랩타임";
    swLapBtn.disabled = true;
    
    swMainTime.textContent = "00:00.00";
    swMsTime.textContent = "00";
    lapList.innerHTML = '';
  }

  function recordLap() {
    const totalTimeStr = formatTime(swElapsedTime);
    const msStr = String(Math.floor((swElapsedTime % 1000) / 10)).padStart(2, '0');
    const fullTime = `${totalTimeStr}.${msStr}`;
    
    let lapTime = swElapsedTime;
    if (swLaps.length > 0) {
      const prevLapsTime = swLaps.reduce((acc, curr) => acc + curr.rawLap, 0);
      lapTime = swElapsedTime - prevLapsTime;
    }

    const lapFormatted = `${formatTime(lapTime)}.${String(Math.floor((lapTime % 1000) / 10)).padStart(2, '0')}`;
    
    const lapData = {
      index: swLaps.length + 1,
      rawLap: lapTime,
      lapStr: lapFormatted,
      totalStr: fullTime
    };

    swLaps.unshift(lapData); // Prepend to show latest lap first
    renderLaps();
  }

  function renderLaps() {
    lapList.innerHTML = '';
    swLaps.forEach(lap => {
      const lapDiv = document.createElement('div');
      lapDiv.className = 'lap-item';
      lapDiv.innerHTML = `
        <span>랩 ${lap.index}</span>
        <span>+ ${lap.lapStr}</span>
        <span>${lap.totalStr}</span>
      `;
      lapList.appendChild(lapDiv);
    });
  }

  function updateStopwatch() {
    swElapsedTime = Date.now() - swStartTime;
    
    const timeStr = formatTime(swElapsedTime);
    const ms = String(Math.floor((swElapsedTime % 1000) / 10)).padStart(2, '0');
    
    swMainTime.textContent = timeStr;
    swMsTime.textContent = ms;
  }

  function formatTime(ms) {
    const totalSecs = Math.floor(ms / 1000);
    const minutes = Math.floor(totalSecs / 60);
    const seconds = totalSecs % 60;
    
    return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }
});
