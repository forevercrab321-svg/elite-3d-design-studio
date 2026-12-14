/**
 * Settings → "Delete my data" (App Store 5.1.1(v): apps that create an account — including an
 * automatic anonymous one — must offer deletion in the app; Google Play account deletion).
 * Two confirmations (the second one only answers after a short delay, so one double tap cannot
 * get through both) → "Deleting…" → result. Success restarts the app at once on the home screen as a
 * new anonymous player, and the restarted app says the data is deleted; offline, a timeout or a server
 * error says so (after a timeout the deletion may have happened: trying again finishes it).
 */
import { L } from '../i18n';
import { deleteMyData, DELETED_NOTE_KEY } from '../backend/supabase';
import { confirmDialog, statusCard } from './confirm';

export const SUPPORT_EMAIL = 'cityhunters2025@gmail.com';

/** Restart on the home screen: the same page without a room, net mode or test name. */
function restartHome(): void {
  const u = new URL(location.href);
  for (const k of ['room', 'net', 'name', 'utm_source', 'utm_medium']) u.searchParams.delete(k);
  u.hash = '';
  location.replace(u.toString());
}

export async function runDeleteFlow(): Promise<void> {
  const first = await confirmDialog({
    title: L('删除我的数据？', 'Delete my data?'),
    body: L(
      '将永久删除你的匿名账号，以及服务器上与它关联的全部数据：金币、外观、进度、对局记录和统计数据；这台设备上的进度、昵称和设置也会清除。之后你会以新的匿名身份重新开始。',
      'This permanently deletes your anonymous account and all data linked to it on our server — coins, cosmetics, progress, match records and statistics — and clears the progress, name and settings on this device. You will start over as a new anonymous player.',
    ),
    yes: L('继续', 'Continue'),
    no: L('取消', 'Cancel'),
  });
  if (!first) return;
  const sure = await confirmDialog({
    title: L('确定永久删除？', 'Delete everything for good?'),
    body: L('删除后无法恢复。', 'This cannot be undone.'),
    yes: L('永久删除', 'Delete forever'),
    no: L('保留我的数据', 'Keep my data'),
    danger: true,
    armMs: 700,
  });
  if (!sure) return;
  const card = statusCard({ title: L('正在删除…', 'Deleting…'), body: L('请保持联网，不要关闭游戏。', 'Stay online and keep the game open.') });
  // On success the app restarts at once (deleteMyData calls restartHome); the next launch says so.
  const res = await deleteMyData(restartHome);
  if (res.ok) return;
  const body =
    res.reason === 'offline'
      ? L('删除数据需要联网。你的数据没有任何改动，请联网后再试。', 'Deleting your data needs an internet connection. Nothing was changed — please try again when you are online.')
      : res.reason === 'timeout'
        ? L('服务器没有及时回应，删除可能没有完成。请再试一次。', 'The server did not answer in time, so the deletion may not have completed. Please try again.')
        : L(`服务器暂时无法完成删除，你的数据没有任何改动。请稍后再试，或发邮件到 ${SUPPORT_EMAIL}。`, `The server could not delete your data right now; nothing was changed. Please try again later, or email ${SUPPORT_EMAIL}.`);
  await card.update({ title: L('没有删除', 'Not deleted'), body, button: L('好', 'OK') });
}

/** After the restart that follows a deletion: one card saying it is done (once). */
export function showDeletedNotice(): void {
  try {
    if (sessionStorage.getItem(DELETED_NOTE_KEY) !== '1') return;
    sessionStorage.removeItem(DELETED_NOTE_KEY);
  } catch {
    return;
  }
  void statusCard({ title: '' }).update({ title: L('数据已删除', 'Your data is deleted'), body: L('你的匿名账号和数据都已删除，现在是一个新的匿名玩家。', 'Your anonymous account and its data are gone; you are now a new anonymous player.'), button: L('好', 'OK') });
}
