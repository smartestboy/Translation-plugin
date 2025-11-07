// content.js 主业务逻辑（无SheetJS粘贴）

let popup = null;
let lastSelection = '';
document.addEventListener('mouseup', function(e) {
  // 如果点击在弹窗内，不处理
  if (popup && popup.contains(e.target)) return;
  const selection = window.getSelection().toString().trim();
  if (selection && selection.split(/\s+/).length === 1 && selection !== lastSelection) {
    lastSelection = selection;
    showPopup(e.pageX, e.pageY, selection);
  } else {
    lastSelection = '';
    removePopup();
  }
});

function showPopup(x, y, word) {
  removePopup();
  popup = document.createElement('div');
  popup.className = 'it-translate-popup';
  popup.innerHTML = `
    <div><b>${word}</b></div>
    <div style="margin-top:6px; font-size:12px;"><label><input type="checkbox" id="interveneCheckbox"> 启用术语库干预</label></div>
    <button id="translate-btn">翻译</button>
    <button id="add-word-btn">加入生词本</button>
    <button id="correct-btn">纠正翻译</button>
    <div id="translate-result"></div>
  `;
  document.body.appendChild(popup);
  popup.style.top = y + 'px';
  popup.style.left = x + 'px';
  // 初始化术语库干预复选框状态并绑定存储
  const chk = popup.querySelector('#interveneCheckbox');
  if (chk) {
    try {
      chrome.storage.local.get(['needIntervene'], function(result) {
        chk.checked = !!result.needIntervene;
      });
    } catch (e) {
      // 环境中没有 chrome.storage 时回退到 false
      chk.checked = false;
    }
    chk.addEventListener('change', function(e) {
      const val = !!e.target.checked;
      try {
        chrome.storage.local.set({ needIntervene: val }, function() {
          console.log('needIntervene set', val);
        });
      } catch (err) {
        console.warn('无法访问 chrome.storage', err);
      }
    });
  }
  // 阻止弹窗内点击事件冒泡，避免被外部监听关闭
  popup.addEventListener('mousedown', function(e) {
    e.stopPropagation();
  });
  document.getElementById('translate-btn').onclick = function(e) {
    e.stopPropagation();
    translateWord(word);
  };
  document.getElementById('add-word-btn').onclick = function(e) {
    e.stopPropagation();
    addWord(word);
  };
  document.getElementById('correct-btn').onclick = function(e) {
    e.stopPropagation();
    correctWord(word);
  };
}

function removePopup() {
  if (popup) popup.remove();
  popup = null;
}

// helper: 弹出并保存百度翻译的appid/secret，完成后可调用回调
function askAuthAndTranslate(callback) {
  const appid = prompt('请输入百度翻译appid：');
  const secret = prompt('请输入百度翻译密钥：');
  if (appid && secret) {
    setAuth(appid, secret);
    const newAuth = { appid, secret };
    // 通知后台并在回调中继续操作
    chrome.runtime.sendMessage({ type: 'set-baidu-auth', appid, secret }, function() {
      if (typeof callback === 'function') callback(newAuth);
    });
  } else {
    const el = document.getElementById('translate-result');
    if (el) el.innerText = '未输入API信息';
  }
}
function addWord(word) {
    // 获取翻译结果
    const translation = document.getElementById('translate-result').innerText || '';
    // 读取生词本并检查重复
    const book = getWordbook();
    if (book.some(item => item.word === word)) {
      alert('该单词已在生词本');
      return;
    }
    // 新增并保存
    const entry = { id: book.length + 1, word, translation };
    book.push(entry);
    saveWordbook(book);
    alert('已加入生词本: ' + word);
    // 仅导出新增条目，调用追加接口
    exportWordbookToExcel([entry], { append: true });
  }

  // 导出生词本为Excel
  function exportWordbookToExcel(entriesOrBook, opts) {
    if (typeof XLSX === 'undefined') {
      alert('XLSX未定义，Excel导出组件未加载，请检查manifest配置。');
      return;
    }

    // 参数可以是完整 book，也可以是仅新增的 entries；当 opts.append === true 时发送到追加接口
    const isAppend = opts && opts.append === true;
    const dataToExport = Array.isArray(entriesOrBook) ? entriesOrBook : (entriesOrBook || []);

    if (!dataToExport.length) {
      // nothing to export
      return;
    }

  // 直接使用传入的数据生成 sheet（新增条目通常只有一条）
  const ws = XLSX.utils.json_to_sheet(dataToExport);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Wordbook');
    const wbout = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });

    // 生成文件名（追加时文件名无关紧要，但保持唯一性）
    const ts = new Date().toISOString().replace(/[:.]/g, '-');
    const filename = `wordbook_${ts}.xlsx`;

    const formData = new FormData();
    formData.append('file', new Blob([wbout], { type: 'application/octet-stream' }), filename);

    const endpoint = isAppend ? 'http://127.0.0.1:5678/append_wordbook' : 'http://127.0.0.1:5678/save_wordbook';
    fetch(endpoint, {
      method: 'POST',
      body: formData,
      mode: 'cors',
      credentials: 'omit'
    }).then(res => res.json()).then(data => {
      if (data && data.success) {
        // 对追加成功不重复提示可以减少干扰，仅提示路径
        if (!isAppend) alert('生词本已保存到本地: ' + (data.path || filename));
      } else {
        alert('保存生词本失败: ' + (data && data.msg ? data.msg : '未知错误'));
      }
    }).catch((err) => {
      console.error('exportWordbookToExcel error', err);
      alert('保存生词本失败，请确认本地Python服务已启动');
    });
  }
  function correctWord(word) {
    // 使用与 addWord 相同的交互风格：简单 prompt + alert，不移除原弹窗
    const translation = prompt('请输入该单词的译文：');
    if (!translation) {
      alert('未输入译文，操作取消。');
      return;
    }

    const resultEl = document.getElementById('translate-result');
    if (resultEl) resultEl.innerText = '保存术语中...';

    fetch('http://127.0.0.1:5678/append_term', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ source: word, target: translation })
    }).then(res => res.json()).then(data => {
      if (data && data.success) {
        alert('术语已保存到本地术语文件。');
        if (resultEl) resultEl.innerText = '';
      } else {
        alert('术语添加失败: ' + (data && data.msg ? data.msg : '未知错误'));
        if (resultEl) resultEl.innerText = '';
      }
    }).catch(err => {
      console.error('append_term error', err);
      alert('术语添加失败，请检查本地服务是否运行。');
      if (resultEl) resultEl.innerText = '';
    });
  }
  function translateWord(word) {
    const resultEl = document.getElementById('translate-result');
    if (resultEl) resultEl.innerText = '翻译中...';
    let auth = getAuth();

    // 先从 storage 读取 needIntervene，然后在闭包中使用该值
    try {
      chrome.storage.local.get(['needIntervene'], function(res) {
        const need = res && res.needIntervene ? 1 : 0;

        // 显示页面内临时 toast，帮助确认发送参数
        showTempToast(`发送请求: ${word}，needIntervene=${need}`);

        function doTranslate() {
          chrome.runtime.sendMessage({ type: 'baidu-translate', word, needIntervene: need }, function(response) {
            if (response && response.needAuth) {
              // background 丢失，需要重新同步 auth
              const localAuth = getAuth();
              if (localAuth && localAuth.appid && localAuth.secret) {
                chrome.runtime.sendMessage({ type: 'set-baidu-auth', appid: localAuth.appid, secret: localAuth.secret }, function() {
                  doTranslate();
                });
              } else {
                askAuthAndTranslate(function(newAuth) {
                  auth = newAuth;
                  doTranslate();
                });
              }
            } else if (response && response.result) {
              const el = document.getElementById('translate-result');
              if (el) el.innerText = response.result;
            } else {
              const el = document.getElementById('translate-result');
              if (el) el.innerText = '翻译失败';
            }
          });
        }

        if (auth && auth.appid && auth.secret) {
          doTranslate();
        } else {
          askAuthAndTranslate(function(newAuth) {
            auth = newAuth;
            doTranslate();
          });
        }
      });
    } catch (e) {
      // 如果 chrome.storage 不可用，仍然尝试不带干预参数的翻译
      function doTranslateFallback() {
        chrome.runtime.sendMessage({ type: 'baidu-translate', word }, function(response) {
          if (response && response.result) {
            const el = document.getElementById('translate-result');
            if (el) el.innerText = response.result;
          } else {
            const el = document.getElementById('translate-result');
            if (el) el.innerText = '翻译失败';
          }
        });
      }
      if (auth && auth.appid && auth.secret) doTranslateFallback();
      else askAuthAndTranslate(function(newAuth) { auth = newAuth; doTranslateFallback(); });
    }
  }
  function getAuth() {
    // 优先sessionStorage，其次localStorage
    let data = sessionStorage.getItem('baidu_auth');
    if (!data) data = localStorage.getItem('baidu_auth');
    if (!data) return null;
    try {
      const { appid, secret } = JSON.parse(atob(data));
      return { appid, secret };
    } catch {
      return null;
    }
  }

  // helpers for wordbook storage
  function getWordbook() {
    try {
      return JSON.parse(localStorage.getItem('wordbook') || '[]');
    } catch (e) {
      return [];
    }
  }

  function saveWordbook(book) {
    try {
      localStorage.setItem('wordbook', JSON.stringify(book));
    } catch (e) {
      console.error('saveWordbook error', e);
    }
  }

  // 保存 auth 到 sessionStorage/localStorage（以 base64 JSON 存储）
  function setAuth(appid, secret) {
    try {
      const data = btoa(JSON.stringify({ appid, secret }));
      sessionStorage.setItem('baidu_auth', data);
      localStorage.setItem('baidu_auth', data);
    } catch (e) {
      console.error('setAuth error', e);
    }
  }
  // 点击其他地方关闭弹窗
  document.addEventListener('mousedown', function(e) {
    if (popup && !popup.contains(e.target)) removePopup();
  });
//})();

// 临时 toast 显示请求参数
function showTempToast(text, duration = 3000) {
  try {
    const id = 'it-translate-toast';
    // 如果已有 toast，先移除
    const existing = document.getElementById(id);
    if (existing) existing.remove();

    const t = document.createElement('div');
    t.id = id;
    t.textContent = text;
    Object.assign(t.style, {
      position: 'fixed',
      right: '20px',
      top: '20px',
      zIndex: 2147483647,
      background: 'rgba(0,0,0,0.75)',
      color: '#fff',
      padding: '8px 12px',
      borderRadius: '4px',
      fontSize: '12px',
      boxShadow: '0 2px 6px rgba(0,0,0,0.3)',
      opacity: '0',
      transition: 'opacity 200ms ease-out'
    });
    document.body.appendChild(t);
    // 强制触发过渡
    requestAnimationFrame(() => { t.style.opacity = '1'; });
    setTimeout(() => {
      t.style.opacity = '0';
      setTimeout(() => { t.remove(); }, 250);
    }, duration);
  } catch (e) {
    // ignore errors in constrained contexts
    console.warn('showTempToast error', e);
  }
}
