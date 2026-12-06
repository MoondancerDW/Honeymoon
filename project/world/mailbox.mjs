// Lilium Moonlight's mailbox uses an unassigned block ID beside the synthetic water block.
export const mailboxId = 4094;
export const mailboxKey = `legacy:${mailboxId}:0`;
export const mailboxType = 'HoneymoonMailbox';
export const mailboxName = 'Почтовый ящик';
export const mailboxItemsField = 'Mail';
export const mailboxSlots = 8;

const oak = 'legacy:5:0';
export const mailboxRecipe = {
  size:[3,3],
  inputs:[oak,oak,oak,oak,'legacy:54:0',oak,null,'creative:280:0',null],
  output:[mailboxKey,1],
};

export function hasMailboxMail(cell) {
  const mail = cell.cell===mailboxKey ? cell.object?.data?.[mailboxItemsField] : undefined;
  return Array.isArray(mail) && mail.length>0;
}
