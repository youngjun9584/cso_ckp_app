'use strict';
const form = document.getElementById('delete-form');
const status = document.getElementById('status');
const button = document.getElementById('submit');
form.addEventListener('submit', async event => {
  event.preventDefault();
  if (!form.reportValidity() || button.disabled) return;
  button.disabled = true;
  status.textContent = '삭제 처리 중…';
  try {
    const response = await fetch('/v1/auth/delete-account', {
      method: 'POST', credentials: 'omit', headers: {'Content-Type':'application/json'},
      body: JSON.stringify({usrId:document.getElementById('usrId').value.trim(),password:document.getElementById('password').value,confirm:'DELETE'}),
    });
    const result = await response.json();
    if (!response.ok || result.deleted !== true) throw new Error(result.error?.message || result.message || '삭제를 완료하지 못했습니다. 입력한 정보와 연결 상태를 확인해 주세요.');
    form.reset(); form.hidden = true;
    status.textContent = '계정이 영구 삭제되었습니다. 더 이상 로그인할 수 없습니다. 별도의 이메일이나 전화 요청은 필요하지 않습니다.';
  } catch (error) {
    status.textContent = error.message || '연결에 실패했습니다. 잠시 후 다시 시도해 주세요.';
    button.disabled = false;
  }
});
