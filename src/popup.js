console.log('popup.js 已加载');
alert('popup.js 已加载');
chrome.storage.local.get(['needIntervene'], function(result) {
  const isChecked = result.needIntervene || false;
  document.getElementById('interveneCheckbox').checked = isChecked;
  console.log('术语库干预初始状态:', isChecked);
});

document.getElementById('interveneCheckbox').addEventListener('change', function(event) {
  const isChecked = event.target.checked;
  chrome.storage.local.set({ needIntervene: isChecked }, function() {
    console.log('术语库干预状态已保存:', isChecked);
  });
});
