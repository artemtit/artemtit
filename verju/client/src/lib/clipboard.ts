export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fallback ниже */
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  document.body.removeChild(ta);
  return ok;
}

export const canShare = (): boolean => typeof navigator !== 'undefined' && typeof navigator.share === 'function';

export async function shareInvite(url: string, code: string): Promise<'shared' | 'cancelled' | 'unsupported'> {
  if (!canShare()) return 'unsupported';
  try {
    await navigator.share({
      title: 'ВЕРЮ — НЕ ВЕРЮ',
      text: `Заходи за мой стол в «Верю — не верю»! Код комнаты: ${code}`,
      url,
    });
    return 'shared';
  } catch {
    return 'cancelled';
  }
}
