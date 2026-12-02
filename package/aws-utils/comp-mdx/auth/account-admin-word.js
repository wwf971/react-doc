// What the console of the account admin says, the same in both of its looks: the mode "admin" of an
// auth provider (AwsAuthAdmin.jsx, a block of a document) and its portal Accounts
// (portal/AwsAuthAdminPortal.jsx, Material UI). Pure: no React.

// the state of an account in one word
export function accountStateGet(user) {
  if (user.status === 'disabled') return 'disabled';
  if (user.cognitoStatus === 'FORCE_CHANGE_PASSWORD') return 'invited';
  if (user.cognitoStatus === 'RESET_REQUIRED') return 'password reset';
  return 'active';
}

// the forms of the console: a new account, the roles of an account, a request approved
export const ACCOUNT_FORM_BY_KIND = {
  create: { title: 'New account', submitLabel: 'Create and invite', note: 'An invitation with a user name and a temporary password goes to the email. The person chooses a password at the first sign-in.' },
  edit: { title: 'Edit roles', submitLabel: 'Save', note: 'The roles say what the account may use: the ones ticked replace the ones it has.' },
  approve: { title: 'Approve the request', submitLabel: 'Approve and invite', note: 'Approving creates the account: an invitation with a user name and a temporary password goes to the email.' },
};

// the actions asked again before they are done (model.adminConfirmSet), and what is said once done
export const ACCOUNT_CONFIRM_BY_ID = {
  disable: { action: 'disable', label: 'Disable', done: 'The account is disabled: it cannot sign in, and its sessions were ended.', question: (user) => `Disable ${user.userName}? It cannot sign in until it is enabled again.` },
  mfaReset: { action: 'mfa/reset', label: 'Turn off', done: 'The authenticator app of the account was turned off.', question: (user) => `Turn off the authenticator app of ${user.userName}?` },
  mfaRequire: {
    action: 'mfa/require', body: { isRequired: true }, label: 'Require', done: 'MFA is required of the account: its sessions were ended, and our services serve it only with one that passed MFA.',
    question: (user) => `Require MFA of ${user.userName}? Every session it holds ends now; it signs in again with the code of its authenticator app${user.isMfaEnabled ? '' : ', which it must turn on first'}.`,
  },
  delete: { action: 'delete', label: 'Delete', done: 'The account was deleted.', question: (user) => `Delete ${user.userName} for good? What our services hold under its user id stays.` },
};

// the actions done at once, with what is said once done
export const ACCOUNT_ACTION_BY_ID = {
  enable: { action: 'enable', done: 'The account can sign in again.' },
  passwordReset: { action: 'password/reset', done: 'An email to choose a new password was sent.' },
  sessionRevoke: { action: 'session/revoke', done: 'Every session of the account was ended.' },
  mfaUnrequire: { action: 'mfa/require', body: { isRequired: false }, done: 'MFA is no longer required of the account.' },
};

// what a role says in a form: its own description, or what the console knows of the role of the admin
export function roleNoteGet(group) {
  return group.description || (group.isAdminGroup ? 'May use this console' : '');
}
