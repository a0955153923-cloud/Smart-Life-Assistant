import React, { useState, useEffect, useRef } from 'react';
import {
  Plus, Trash2, Edit3, CheckCircle2, Circle, Clock, ShoppingCart,
  Mic, MicOff, ChevronLeft, ChevronRight, ListTodo, Bell, Flag,
  Settings, Calendar as CalendarIcon, X, AlertCircle
} from 'lucide-react';

// --- 配置與常數 ---
const URGENCY_LEVELS = [
  { id: 'today', label: '當日完成', color: 'text-orange-600', bg: 'bg-orange-100' },
  { id: '3days', label: '三天內', color: 'text-yellow-600', bg: 'bg-yellow-100' },
  { id: '1week', label: '一週內', color: 'text-green-600', bg: 'bg-green-100' },
  { id: 'none', label: '不限時', color: 'text-gray-500', bg: 'bg-gray-100' },
  { id: 'custom', label: '指定日', color: 'text-blue-600', bg: 'bg-blue-100' },
];

const REPEAT_OPTIONS = [
  { id: 'none', label: '不重複' },
  { id: 'daily', label: '每天' },
  { id: 'weekly', label: '每週' },
  { id: 'monthly', label: '每月' },
];

const DEFAULT_MARKERS = [
  { id: 'work', label: '上班', color: '#ef4444' },
  { id: 'holiday', label: '放假', color: '#22c55e' },
  { id: 'trip', label: '出遊', color: '#3b82f6' },
  { id: 'other', label: '其他', color: '#a855f7' },
];

const FORM_TYPES = [
  { id: 'event', label: '行程', icon: <Clock size={16}/> },
  { id: 'todo', label: '待辦', icon: <ListTodo size={16}/> },
  { id: 'shopping', label: '購物', icon: <ShoppingCart size={16}/> },
  { id: 'notification', label: '通知', icon: <Bell size={16}/> },
  { id: 'marker', label: '標記', icon: <Flag size={16}/> },
];

// --- 工具函數 ---
const formatDate = (date) => {
  const d = new Date(date);
  const month = '' + (d.getMonth() + 1);
  const day = '' + d.getDate();
  const year = d.getFullYear();
  return [year, month.padStart(2, '0'), day.padStart(2, '0')].join('-');
};
const getDayOfWeek = (dateStr) => ['日', '一', '二', '三', '四', '五', '六'][new Date(dateStr).getDay()];
const generateId = () => Date.now().toString(36) + Math.random().toString(36).substr(2);

const App = () => {
  // --- 狀態管理 ---
  const [tasks, setTasks] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [calendarMarkers, setCalendarMarkers] = useState({}); 
  const [currentTab, setCurrentTab] = useState('timeline');
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingItem, setEditingItem] = useState(null); 
  const [isListening, setIsListening] = useState(false);
  const [touchStart, setTouchStart] = useState(null);
  const [alerts, setAlerts] = useState([]);

  // 表單狀態
  const [formType, setFormType] = useState('event');
  const [formText, setFormText] = useState('');
  const [formDate, setFormDate] = useState(formatDate(new Date()));
  const [formEndDate, setFormEndDate] = useState(formatDate(new Date()));
  const [formStartTime, setFormStartTime] = useState('');
  const [formEndTime, setFormEndTime] = useState('');
  const [formUrgency, setFormUrgency] = useState('today');
  const [formDeadline, setFormDeadline] = useState('');
  const [formRepeat, setFormRepeat] = useState('none');
  const [formNotifyTime, setFormNotifyTime] = useState('');
  const [formMarkerId, setFormMarkerId] = useState('work');

  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const recognitionRef = useRef(null);

  // --- 初始化與自動化 ---
  useEffect(() => {
    const load = (key, setter) => {
      const saved = localStorage.getItem(`smart-v5-${key}`);
      if (saved) setter(JSON.parse(saved));
    };
    load('tasks', setTasks); 
    load('notifications', setNotifications);
    load('calendarMarkers', setCalendarMarkers);
  }, []);

  useEffect(() => {
    const save = (key, val) => localStorage.setItem(`smart-v5-${key}`, JSON.stringify(val));
    save('tasks', tasks); 
    save('notifications', notifications);
    save('calendarMarkers', calendarMarkers);
  }, [tasks, notifications, calendarMarkers]);

  // 自動檢查過期與通知
  useEffect(() => {
    const autoProcess = () => {
      const now = new Date();
      const todayStr = formatDate(now);
      const tomorrow = new Date(now);
      tomorrow.setDate(tomorrow.getDate() + 1);
      const tomorrowStr = formatDate(tomorrow);

      setTasks(prevTasks => {
        // 清理已完成超過12小時的購物清單
        const filtered = prevTasks.filter(task => {
          if (task.type === 'shopping' && task.completed && task.completedAt) {
            const completedTime = new Date(task.completedAt);
            const hoursDiff = (now - completedTime) / (1000 * 60 * 60);
            return hoursDiff < 12;
          }
          return true;
        });
        
        // 自動升級緊急程度
        const updated = filtered.map(task => {
            if (task.type === 'task' && !task.date && task.deadline && !task.completed) {
              const deadlineDate = new Date(task.deadline);
              const todayDate = new Date(todayStr);
              const diffDays = Math.ceil((deadlineDate - todayDate) / (1000 * 60 * 60 * 24));
              
              let newUrgency = task.urgency;
              if (diffDays <= 0) newUrgency = 'today';
              else if (diffDays <= 3) newUrgency = '3days';
              else if (diffDays <= 7) newUrgency = '1week';
              
              return { ...task, urgency: newUrgency };
            }
            return task;
          });

        // 產生提醒
        const newAlerts = [];
        updated.forEach(task => {
          if (task.completed) return;
          let dueDateStr = task.urgency === 'custom' ? task.deadline : (task.urgency === 'today' ? task.createdAt.split('T')[0] : null);
          if (dueDateStr === todayStr) newAlerts.push({ id: task.id, text: `今天到期: ${task.text}` });
          else if (dueDateStr === tomorrowStr) newAlerts.push({ id: task.id, text: `明天到期: ${task.text}` });
        });
        setAlerts(newAlerts);

        return updated;
      });
    };

    autoProcess();
    const interval = setInterval(autoProcess, 60000 * 30);
    return () => clearInterval(interval);
  }, []);

  // --- 操作邏輯 ---
  const resetForm = () => {
    setFormText(''); setFormStartTime(''); setFormEndTime(''); setFormNotifyTime('');
    setFormDate(formatDate(new Date())); setFormEndDate(formatDate(new Date()));
    setFormUrgency('today'); setFormDeadline(''); setFormRepeat('none'); setEditingItem(null);
  };

  const handleOpenAdd = () => { resetForm(); setShowAddModal(true); };

  const handleSubmit = () => {
    if (formType !== 'marker' && !formText.trim()) return;

    if (formType === 'marker') {
        const start = new Date(formDate); const end = new Date(formEndDate);
        const newMarkers = { ...calendarMarkers };
        for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
          newMarkers[formatDate(d)] = formMarkerId;
        }
        setCalendarMarkers(newMarkers);
    } else if (formType === 'notification') {
      const data = {
        id: editingItem?.id || generateId(),
        text: formText, date: formDate, time: formNotifyTime, repeat: formRepeat,
        createdAt: editingItem?.createdAt || new Date().toISOString()
      };
      if (editingItem) setNotifications(notifications.map(n => n.id === data.id ? data : n));
      else setNotifications([...notifications, data]);
    } else {
      const data = {
        id: editingItem?.id || generateId(),
        text: formText,
        type: formType === 'shopping' ? 'shopping' : (formType === 'event' ? 'event' : 'task'),
        completed: editingItem?.completed || false,
        completedAt: editingItem?.completedAt || null,
        createdAt: editingItem?.createdAt || new Date().toISOString(),
        date: formType === 'event' ? formDate : null,
        startTime: formType === 'event' ? formStartTime : null,
        endTime: formType === 'event' ? formEndTime : null,
        urgency: formType === 'todo' ? formUrgency : 'none',
        deadline: formType === 'todo' && formUrgency === 'custom' ? formDeadline : null,
      };
      if (editingItem) setTasks(tasks.map(t => t.id === data.id ? data : t));
      else setTasks([...tasks, data]);
    }
    resetForm(); setShowAddModal(false);
  };

  const toggleTask = (id) => {
    setTasks(tasks.map(t => {
      if (t.id === id) {
        const isCompleted = !t.completed;
        return { ...t, completed: isCompleted, completedAt: isCompleted ? new Date().toISOString() : null };
      }
      return t;
    }));
  };

  const changeDay = (offset) => {
    const newDate = new Date(selectedDate);
    newDate.setDate(newDate.getDate() + offset);
    setSelectedDate(newDate);
  };

  const onTouchStart = (e) => setTouchStart(e.targetTouches[0].clientX);
  const onTouchEnd = (e) => {
    if (!touchStart) return;
    const diff = touchStart - e.changedTouches[0].clientX;
    if (diff > 50) changeDay(1);
    if (diff < -50) changeDay(-1);
    setTouchStart(null);
  };

  const handleVoiceInput = () => {
    if (!SpeechRecognition) { alert("此瀏覽器不支援語音"); return; }
    if (isListening) { recognitionRef.current?.stop(); return; }
    
    const recognition = new SpeechRecognition();
    recognition.lang = 'zh-TW';
    recognitionRef.current = recognition;
    recognition.onstart = () => setIsListening(true);
    recognition.onend = () => setIsListening(false);
    recognition.onresult = (event) => {
      const transcript = event.results[0][0].transcript;
      let type = 'todo';
      if (transcript.includes('買') || transcript.includes('清單')) type = 'shopping';
      else if (transcript.includes('提醒') || transcript.includes('通知')) type = 'notification';
      else if (transcript.includes('行程') || transcript.includes('去')) type = 'event';
      else if (transcript.includes('假') || transcript.includes('紀念日')) type = 'marker';
      
      setFormText(transcript);
      setFormType(type);
      setShowAddModal(true);
    };
    recognition.start();
  };

  // --- 畫面渲染組件 ---
  const renderTimeline = () => {
    const currentStr = formatDate(selectedDate);
    const dayTasks = tasks.filter(t => t.type === 'event' && t.date === currentStr);
    const marker = calendarMarkers[currentStr];
    
    return (
      <div className="space-y-4">
         {/* 日期頭部 */}
        <div className="bg-blue-500 text-white p-6 rounded-3xl shadow-lg relative overflow-hidden" 
             onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
          <div className="flex justify-between items-end relative z-10">
            <div>
              <div className="text-sm opacity-80">{selectedDate.getFullYear()}</div>
              <div className="text-4xl font-bold">{selectedDate.getMonth() + 1}月{selectedDate.getDate()}日</div>
              <div className="text-lg opacity-90 mt-1">星期{getDayOfWeek(currentStr)}</div>
            </div>
            {marker && (
              <div className="bg-white/20 px-3 py-1 rounded-full text-sm backdrop-blur-sm">
                 {DEFAULT_MARKERS.find(m => m.id === marker)?.label}
              </div>
            )}
          </div>
        </div>

        {/* 提醒通知 */}
        {alerts.length > 0 && (
          <div className="bg-red-50 p-3 rounded-xl border border-red-100">
            {alerts.map((a, i) => (
               <div key={i} className="text-red-600 text-sm flex items-center gap-2 mb-1">
                 <AlertCircle size={14}/> {a.text}
               </div>
            ))}
          </div>
        )}

        {/* 今日行程 */}
        <div className="space-y-2">
            <h3 className="text-gray-500 text-sm font-bold ml-1">今日行程</h3>
            {dayTasks.length === 0 ? (
                <div className="text-gray-400 text-center py-4 text-sm">無行程</div>
            ) : (
                dayTasks.map(task => (
                    <div key={task.id} className="bg-white p-4 rounded-2xl shadow-sm border border-gray-100 flex gap-3">
                        <div className="flex flex-col items-center justify-center px-2 border-r border-gray-100">
                           <span className="text-xs font-bold text-gray-600">{task.startTime || '--:--'}</span>
                        </div>
                        <div className="flex-1">
                            <div className="font-bold text-gray-800">{task.text}</div>
                            {task.endTime && <div className="text-xs text-gray-400">至 {task.endTime}</div>}
                        </div>
                        <button onClick={() => { setTasks(tasks.filter(t => t.id !== task.id)); }} className="text-gray-300">
                            <Trash2 size={16}/>
                        </button>
                    </div>
                ))
            )}
        </div>
      </div>
    );
  };

  const renderTodoList = (type) => {
    const list = tasks.filter(t => t.type === type && !t.completed);
    return (
      <div className="space-y-3 pb-20">
        <h2 className="text-xl font-bold text-gray-800 px-2">{type === 'shopping' ? '購物清單' : '待辦事項'}</h2>
        {list.map(item => (
            <div key={item.id} className="bg-white p-4 rounded-2xl shadow-sm border border-gray-100 flex items-center gap-3">
                <button onClick={() => toggleTask(item.id)} className={item.completed ? "text-green-500" : "text-gray-300"}>
                    {item.completed ? <CheckCircle2 /> : <Circle />}
                </button>
                <div className="flex-1">
                    <div className={item.completed ? "line-through text-gray-400" : "text-gray-800"}>{item.text}</div>
                    {item.urgency && item.urgency !== 'none' && (
                        <span className={`text-xs px-2 py-0.5 rounded-full ${URGENCY_LEVELS.find(u=>u.id===item.urgency)?.bg} ${URGENCY_LEVELS.find(u=>u.id===item.urgency)?.color}`}>
                            {URGENCY_LEVELS.find(u=>u.id===item.urgency)?.label}
                        </span>
                    )}
                </div>
                <button onClick={() => { setEditingItem(item); setFormText(item.text); setFormType(type); setShowAddModal(true); }}>
                    <Edit3 size={16} className="text-gray-400"/>
                </button>
            </div>
        ))}
      </div>
    );
  };

  return (
    <div className="h-screen w-full bg-gray-50 flex flex-col font-sans overflow-hidden">
      {/* 主內容區 */}
      <div className="flex-1 overflow-y-auto p-4 hide-scrollbar">
        {currentTab === 'timeline' && renderTimeline()}
        {currentTab === 'todo' && renderTodoList('task')}
        {currentTab === 'shopping' && renderTodoList('shopping')}
        {currentTab === 'calendar' && <div className="text-center mt-10 text-gray-400">月曆模式開發中...</div>}
      </div>

      {/* 底部導覽列 */}
      <div className="bg-white border-t border-gray-200 px-4 py-2 flex justify-between items-center pb-safe">
        <button onClick={() => setCurrentTab('timeline')} className={`p-2 flex flex-col items-center ${currentTab === 'timeline' ? 'text-blue-600' : 'text-gray-400'}`}>
            <Clock size={24} /> <span className="text-[10px]">概覽</span>
        </button>
        <button onClick={() => setCurrentTab('todo')} className={`p-2 flex flex-col items-center ${currentTab === 'todo' ? 'text-blue-600' : 'text-gray-400'}`}>
            <ListTodo size={24} /> <span className="text-[10px]">待辦</span>
        </button>
        
        {/* 新增按鈕 (凸起效果) */}
        <div className="relative -top-5">
            <button onClick={handleOpenAdd} className="bg-blue-600 text-white p-4 rounded-full shadow-lg hover:scale-105 transition-transform">
                <Plus size={28} />
            </button>
        </div>

        <button onClick={() => setCurrentTab('shopping')} className={`p-2 flex flex-col items-center ${currentTab === 'shopping' ? 'text-blue-600' : 'text-gray-400'}`}>
            <ShoppingCart size={24} /> <span className="text-[10px]">購物</span>
        </button>
        <button onClick={() => setCurrentTab('calendar')} className={`p-2 flex flex-col items-center ${currentTab === 'calendar' ? 'text-blue-600' : 'text-gray-400'}`}>
            <CalendarIcon size={24} /> <span className="text-[10px]">月曆</span>
        </button>
      </div>

      {/* 新增/編輯 Modal */}
      {showAddModal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-end sm:items-center sm:justify-center animate-fade-in">
            <div className="bg-white w-full sm:w-96 rounded-t-3xl sm:rounded-3xl p-6 shadow-2xl animate-slide-up">
                <div className="flex justify-between items-center mb-6">
                    <h3 className="text-lg font-bold text-gray-800">新增事項</h3>
                    <button onClick={() => setShowAddModal(false)} className="bg-gray-100 p-2 rounded-full"><X size={20}/></button>
                </div>

                {/* 類型選擇 */}
                <div className="flex gap-2 mb-4 overflow-x-auto pb-2">
                    {FORM_TYPES.map(type => (
                        <button key={type.id} onClick={() => setFormType(type.id)}
                            className={`flex items-center gap-1 px-3 py-2 rounded-xl text-sm whitespace-nowrap transition-colors ${formType === type.id ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-600'}`}>
                            {type.icon} {type.label}
                        </button>
                    ))}
                </div>

                {/* 輸入內容 */}
                <div className="relative mb-4">
                    <input type="text" placeholder="輸入事項內容..." value={formText} onChange={e => setFormText(e.target.value)}
                        className="w-full bg-gray-50 border-none p-4 rounded-2xl text-lg focus:ring-2 focus:ring-blue-200 transition-all"/>
                    <button onClick={handleVoiceInput} className={`absolute right-3 top-3 p-2 rounded-full ${isListening ? 'bg-red-500 text-white animate-pulse' : 'text-gray-400'}`}>
                        {isListening ? <MicOff size={20}/> : <Mic size={20}/>}
                    </button>
                </div>

                {/* 條件式欄位 */}
                {formType === 'event' && (
                    <div className="flex gap-3 mb-4">
                        <input type="date" value={formDate} onChange={e => setFormDate(e.target.value)} className="flex-1 bg-gray-50 p-3 rounded-xl border-none"/>
                        <input type="time" value={formStartTime} onChange={e => setFormStartTime(e.target.value)} className="bg-gray-50 p-3 rounded-xl border-none"/>
                    </div>
                )}

                {formType === 'todo' && (
                     <div className="flex flex-wrap gap-2 mb-4">
                        {URGENCY_LEVELS.filter(u=>u.days >= 0).map(u => (
                            <button key={u.id} onClick={() => setFormUrgency(u.id)} 
                                className={`px-3 py-1 rounded-full text-xs border ${formUrgency === u.id ? 'bg-blue-50 border-blue-500 text-blue-600' : 'border-gray-200 text-gray-500'}`}>
                                {u.label}
                            </button>
                        ))}
                     </div>
                )}

                <button onClick={() => handleSubmit(true)} className="w-full bg-blue-600 text-white py-4 rounded-2xl font-bold text-lg hover:bg-blue-700 active:scale-95 transition-all">
                    確認新增
                </button>
            </div>
        </div>
      )}
    </div>
  );
};

export default App;