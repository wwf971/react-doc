import { useEffect, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { DeskBar, DeskBarDivider, DeskBarSpace, DeskBarTitle, DeskDocPageButton, DeskShell, DeskSide, DeskSideNote, DeskSideTitle, DeskSideTree } from '@wwf971/react-comp-misc/mui/desk';
import { ActionButton, ActionMenu, DataTable, FormDialog, RowActions, SearchField } from '@wwf971/react-comp-misc/mui';
import { CheckList } from '@wwf971/react-comp-misc/mui/FormFields.jsx';
import { FactTile, FactTileGrid } from '@wwf971/react-comp-misc/mui/FactTile.jsx';
import { hostSet } from '@wwf971/react-comp-misc/mui/host.js';
import { wordListOf } from '@wwf971/react-comp-misc/mui/name-match.js';
import { Alert, Box, Button, Chip, CircularProgress, ListItemIcon, Menu, MenuItem, Snackbar, Stack, TextField, Typography } from '@wwf971/react-comp-misc/mui/material.js';
import { CalendarClock, Ellipsis, Inbox, KeyRound, LogIn, LogOut, Mail, RefreshCw, ShieldCheck, Smartphone, UserPlus, UserRound, Users } from '../../../../../main/frontend/UICommon.js';
import { PortalSwitcher } from '../../../../../main/comp-doc/portal/PortalSwitcher.jsx';
import { useDocStores } from '../../../../../main/frontend/src/store/context.js';
import { timeTextDisplay } from '../../../../../main/frontend/src/lib/time-text.js';
import { authAccountModelGet } from '../AuthAccountModel.js';
import { AwsAuthMfaPopup } from '../AwsAuthSession.jsx';
import { ACCOUNT_ACTION_BY_ID, ACCOUNT_CONFIRM_BY_ID, ACCOUNT_FORM_BY_KIND, accountStateGet, roleNoteGet, secondCodeDetailGet, secondCodeTextGet } from '../account-admin-word.js';

// The portal Accounts of a Cognito auth provider (../../../doc/README.md#the-portal-accounts): the
// console of the account admin as an app in the whole window, drawn with the Material UI kit of
// react-comp-misc in the look of the apps of react-doc (the desk, as cv's Desk and the Console of
// db-migration-doc are). Its state is the model of the provider (AuthAccountModel), the one the mode
// "admin" draws in a document: the same accounts, forms and words (../account-admin-word.js), and
// every change is a call of the account service, which decides who may (account-admin, MFA on).
//
//   ┌ [Accounts ⌄] │ Accounts 4 accounts [⌕ find] [+ New account]        [● wwf971 ⌄] [Doc page] ┐
//   ├────────────────┬────────────────────────────────────────────────────────────────────────┤
//   │ Every account 4│ Every account                                           [Read again]   │
//   │ Requests      0│ every account of the user pool; a click opens one                      │
//   │ ROLES          │ ┌ user name │ name │ email │ state │ roles │ MFA │ created │ [Edit roles][⋯] ┐
//   │ account-admin 2│ │ (columns resized by dragging the border between two heads)              │
//   │ doc-storage   3│ └──────────────────────────────────────────────────────────────────────┘
//   └────────────────┴────────────────────────────────────────────────────────────────────────┘
//
// The place shown is the address of the portal (at: "" every account, "requests", "role/{name}"),
// so Back and Forward are the browser's. A click on an account opens it (its basic things, its
// actions); Edit roles stands in its row; the other actions are under its ⋯. Its words are English:
// it is for the account admins of a deployment.

// what the kit remembers of how the portal was left (the widths a reader gave the columns of a
// table): in the storage of this browser, where there is one, else for the visit
const UI_STATE_PREFIX = 'react-comp-misc-mui.';
const uiStateMemory = new Map();
hostSet({
	uiState: {
		get(key) {
			if (uiStateMemory.has(key)) return uiStateMemory.get(key);
			try {
				const text = window.localStorage.getItem(`${UI_STATE_PREFIX}${key}`);
				return text ? JSON.parse(text) : null;
			} catch {
				return null;
			}
		},
		set(key, value) {
			uiStateMemory.set(key, value);
			try {
				if (value === null || value === undefined) window.localStorage.removeItem(`${UI_STATE_PREFIX}${key}`);
				else window.localStorage.setItem(`${UI_STATE_PREFIX}${key}`, JSON.stringify(value));
			} catch {
				// the storage is closed: kept for the visit
			}
		},
		defaultOf() {
			return null;
		},
	},
});

const PLACE_REQUESTS = 'requests';
const PLACE_ROLE_PREFIX = 'role/';

// the place of the address: every account, the requests, the accounts holding one role
function placeRead(at) {
	const text = String(at ?? '').replace(/^\/+/, '');
	if (text === PLACE_REQUESTS) return { kind: 'requests', path: PLACE_REQUESTS };
	if (text.startsWith(PLACE_ROLE_PREFIX)) {
		const role = decodeURIComponent(text.slice(PLACE_ROLE_PREFIX.length));
		if (role) return { kind: 'role', role, path: `${PLACE_ROLE_PREFIX}${role}` };
	}
	return { kind: 'accounts', path: '' };
}

// as wide as a time shown with its zone: a column of times keeps one width
const TIME_SAMPLE = '2026-11-14 23:15 +09';
const countText = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;
const ICON = { size: 16, 'aria-hidden': true };

// whether the account is the one signed in
function isSelfGet(user, model) {
	const subject = model.session.identity?.subject ?? '';
	return Boolean(user && subject) && (user.identityList ?? []).some((identity) => identity.userIdFromAuth === subject);
}

// what stands under the user name of an account: its name, and its email where it is not the user name
const accountSubGet = (user) => [user.name, user.email && user.email !== user.userName ? user.email : ''].filter(Boolean).join(' · ');

// a sentence of a description, ended
const sentenceOf = (text) => (text && !/[.!?]$/.test(text) ? `${text}.` : text);

// the words of an account a search finds it by
const accountTextGet = (user) => [user.userName, user.name, user.email, ...(user.groupList ?? [])].filter(Boolean).join(' ').toLowerCase();
const requestTextGet = (request) => [request.email, request.name, request.note].filter(Boolean).join(' ').toLowerCase();

export const AwsAuthAdminPortal = observer(function AwsAuthAdminPortal({ config = {} }) {
	const portal = config.portal;
	const service = config.objectFrontend;
	const { authStore } = useDocStores();
	if (!portal || !service) return <p className="doc-error">AwsAuthAdminPortal is the component of the portal Accounts of a Cognito auth provider.</p>;
	if (!authStore) return <p className="doc-error">The page has no auth layer.</p>;
	return <AdminPortalBody portal={portal} authStore={authStore} providerRef={service.ref} />;
});

const AdminPortalBody = observer(function AdminPortalBody({ portal, authStore, providerRef }) {
	const model = authAccountModelGet(authStore, providerRef);
	const provider = authStore.providerGet(providerRef);
	const session = authStore.sessionGet(providerRef);
	const subject = session.status === 'signedIn' ? session.identity?.subject ?? '' : '';
	const [find, findSet] = useState('');
	const [userIdOpen, userIdOpenSet] = useState('');
	useEffect(() => {
		model.sessionSync();
		if (subject && model.admin.status === 'idle') void model.adminLoad();
	}, [model, subject]);

	const place = placeRead(portal.at);
	const go = (path) => {
		findSet('');
		portal.atSet(path);
	};
	const { admin } = model;
	const isOpen = session.status === 'signedIn' && (admin.status === 'done' || admin.userList.length > 0);
	const userOpen = admin.userList.find((one) => one.userId === userIdOpen);
	return (
		<DeskShell className="aws-auth-portal" device={portal.device} lang="en"
			bar={<AdminBar portal={portal} model={model} authStore={authStore} providerRef={providerRef} isOpen={isOpen} find={find} findSet={findSet} />}
			side={<AdminSide model={model} place={place} isOpen={isOpen} onGo={go} />}
			after={(
				<>
					{userOpen ? <AccountDialog model={model} user={userOpen} onClose={() => userIdOpenSet('')} /> : null}
					<AccountFormDialog model={model} />
					<AccountConfirmDialog model={model} />
					<AwsAuthMfaPopup model={model} owner="portal" />
					<Snackbar open={Boolean(admin.action.message)} autoHideDuration={admin.action.isError ? null : 6000} onClose={(event, reason) => { if (reason !== 'clickaway') model.adminMessageClear(); }} anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}>
						<Alert severity={admin.action.isError ? 'error' : 'success'} onClose={() => model.adminMessageClear()}>{admin.action.message}</Alert>
					</Snackbar>
				</>
			)}>
			<Box sx={{ px: 3, pt: 2.25, pb: 6, maxWidth: 1320 }}>
				{provider.status === 'loading' ? <AdminWait text="Reading the auth provider" /> : null}
				{provider.status !== 'loading' && provider.status !== 'ready' ? <AdminClosed title="No auth provider" text={`${provider.name || providerRef}: ${provider.message}`} /> : null}
				{provider.status === 'ready' && !provider.config.accountApiUrl ? <AdminClosed title="No account service" text={`${provider.name || providerRef} names no account service (metadata.auth.accountApiUrl): there are no accounts to manage here.`} /> : null}
				{provider.status === 'ready' && provider.config.accountApiUrl ? (
					<AdminPlace model={model} authStore={authStore} providerRef={providerRef} place={place} find={find} isOpen={isOpen} onUserOpen={(user) => { model.adminUserChoose(user.userId); userIdOpenSet(user.userId); }} />
				) : null}
			</Box>
		</DeskShell>
	);
});

// ------------------------------------------------------------------ the bar

const AdminBar = observer(function AdminBar({ portal, model, authStore, providerRef, isOpen, find, findSet }) {
	const { admin } = model;
	const placeKind = placeRead(portal.at).kind;
	return (
		<DeskBar label="Accounts">
			<PortalSwitcher />
			<DeskBarDivider />
			<DeskBarTitle title="Accounts" count={isOpen ? countText(admin.userList.length, 'account') : ''} />
			<SearchField className="desk-kit-find" fullWidth={false} value={find} onChange={findSet}
				placeholder={placeKind === 'requests' ? 'Find a request' : 'Find an account'}
				label={placeKind === 'requests' ? 'Find a request by its email, name or note' : 'Find an account by its user name, name, email or role'} />
			<ActionButton variant="contained" size="small" icon={<UserPlus {...ICON} />} disabled={!isOpen} disabledWhy="Sign in with an account admin first"
				onClick={() => model.adminFormOpen('create')}>New account</ActionButton>
			<DeskBarSpace />
			<AccountChip authStore={authStore} providerRef={providerRef} />
			<DeskDocPageButton label="Doc page" title="Leave the app for the pages of its doc page" onClick={() => portal.docOpen()} />
		</DeskBar>
	);
});

// who is signed in, with what is done to the session: signing out, or in
const AccountChip = observer(function AccountChip({ authStore, providerRef }) {
	const [anchor, anchorSet] = useState(null);
	const session = authStore.sessionGet(providerRef);
	if (session.status !== 'signedIn') {
		return <Button size="small" variant="outlined" startIcon={<LogIn {...ICON} />} onClick={() => void authStore.signInOpen(providerRef, { reason: 'The portal Accounts is for an account admin.' })}>Sign in</Button>;
	}
	const identity = session.identity ?? {};
	const who = identity.userName || identity.name || identity.email || 'Signed in';
	return (
		<>
			<Button size="small" variant="text" color="inherit" startIcon={<UserRound {...ICON} />} aria-haspopup="menu" onClick={(event) => anchorSet(event.currentTarget)}
				sx={{ maxWidth: 220, '& .MuiButton-startIcon': { flex: 'none' } }}>
				<Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{who}</Box>
			</Button>
			<Menu anchorEl={anchor} open={Boolean(anchor)} onClose={() => anchorSet(null)} anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }} transformOrigin={{ vertical: 'top', horizontal: 'right' }}>
				<Box sx={{ px: 2, py: 1, maxWidth: 300 }}>
					<Typography variant="subtitle2" noWrap>{who}</Typography>
					{identity.email && identity.email !== who ? <Typography variant="body2" color="text.secondary" noWrap>{identity.email}</Typography> : null}
					{/* the tab uses the account through a link: said in place of its roles, and the link is left, not signed out */}
					<Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 0.5 }}>
						{identity.link ? (identity.link.permission === 'edit' ? 'Shared link' : 'Shared link · read only') : (identity.roleList ?? []).join(', ') || 'no role'}
					</Typography>
				</Box>
				<MenuItem title={identity.link ? 'Stop using the link in this tab' : undefined} onClick={() => { anchorSet(null); void authStore.signOut(providerRef); }}>
					<ListItemIcon><LogOut {...ICON} /></ListItemIcon>{identity.link ? 'Leave' : 'Sign out'}
				</MenuItem>
			</Menu>
		</>
	);
});

// ------------------------------------------------------------------ the places at the left

const AdminSide = observer(function AdminSide({ model, place, isOpen, onGo }) {
	const { admin } = model;
	if (!isOpen) {
		return (
			<DeskSide label="Places">
				<DeskSideNote>The accounts show once an account admin is signed in.</DeskSideNote>
			</DeskSide>
		);
	}
	const holderCountOf = (role) => admin.userList.filter((user) => (user.groupList ?? []).includes(role)).length;
	return (
		<DeskSide label="Accounts and roles">
			<DeskSideTree pathSelected={place.path} onGo={onGo} nodeList={[
				{ path: '', label: 'Every account', icon: <Users {...ICON} />, count: admin.userList.length },
				{ path: PLACE_REQUESTS, label: 'Requests', secondary: 'asking for an account', icon: <Inbox {...ICON} />, count: admin.requestList.length },
			]} />
			<DeskSideTitle>Roles</DeskSideTitle>
			<DeskSideTree pathSelected={place.path} onGo={onGo} nodeList={admin.groupList.map((group) => ({
				path: `${PLACE_ROLE_PREFIX}${group.name}`,
				label: group.name,
				icon: group.isAdminGroup ? <KeyRound {...ICON} /> : <ShieldCheck {...ICON} />,
				count: holderCountOf(group.name),
			}))} />
			<DeskSideNote>A role says what an account may use. Give it in Edit roles of the account.</DeskSideNote>
		</DeskSide>
	);
});

// ------------------------------------------------------------------ the place shown

// why there is nothing to manage yet, with the way in where there is one
function AdminClosed({ title, text, children }) {
	return (
		<Box sx={{ maxWidth: 620, mx: 'auto', mt: 8 }}>
			<Typography variant="h6" component="h1" sx={{ mb: 1 }}>{title}</Typography>
			<Typography variant="body2" color="text.secondary" component="div">{text}</Typography>
			{children ? <Stack direction="row" spacing={1} sx={{ mt: 2.5 }}>{children}</Stack> : null}
		</Box>
	);
}

function AdminWait({ text }) {
	return (
		<Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', justifyContent: 'center', mt: 10, color: 'text.secondary' }}>
			<CircularProgress size={18} />
			<Typography variant="body2">{text}</Typography>
		</Stack>
	);
}

const AdminPlace = observer(function AdminPlace({ model, authStore, providerRef, place, find, isOpen, onUserOpen }) {
	const { admin } = model;
	const session = authStore.sessionGet(providerRef);
	const providerName = authStore.providerGet(providerRef).name || 'the auth provider';
	if (session.status !== 'signedIn') {
		return (
			<AdminClosed title="Sign in as an account admin" text={<>The accounts of {providerName} are managed by an account holding the role <b>account-admin</b>. Nobody is signed in.</>}>
				<Button variant="contained" startIcon={<LogIn {...ICON} />} onClick={() => void authStore.signInOpen(providerRef, { reason: 'The portal Accounts is for an account admin.' })}>Sign in</Button>
			</AdminClosed>
		);
	}
	if (admin.status === 'refused' && admin.reason === 'mfaRequired') {
		return (
			<AdminClosed title="Turn on the authenticator app" text="An account admin signs in with an authenticator app. Turn it on for this account to open the accounts: from then on its code is asked at every sign-in.">
				<Button variant="contained" startIcon={<Smartphone {...ICON} />} onClick={() => void model.mfaOpen('portal')}>Turn on the authenticator app…</Button>
			</AdminClosed>
		);
	}
	if (admin.status === 'refused') {
		const who = session.identity?.userName || session.identity?.email || 'The account signed in';
		return (
			<AdminClosed title="Not an account admin"
				text={admin.reason === 'adminRequired' ? <>{who} does not hold the role <b>account-admin</b>, which manages the accounts. Sign in with an account that holds it, or ask an account admin to give it.</> : admin.message}>
				<Button variant="outlined" startIcon={<RefreshCw {...ICON} />} onClick={() => void model.adminLoad()}>Read again</Button>
				<Button variant="text" onClick={() => void authStore.signOut(providerRef)}>{session.identity?.link ? 'Leave' : 'Sign out'}</Button>
			</AdminClosed>
		);
	}
	if (admin.status === 'error') {
		return (
			<AdminClosed title="The accounts could not be read" text={admin.message}>
				<Button variant="outlined" startIcon={<RefreshCw {...ICON} />} onClick={() => void model.adminLoad()}>Try again</Button>
			</AdminClosed>
		);
	}
	if (!isOpen) return <AdminWait text="Reading the accounts" />;

	const wordList = wordListOf(find);
	const isFound = (text) => wordList.every((word) => text.includes(word));
	if (place.kind === 'requests') {
		const requestList = admin.requestList.filter((request) => isFound(requestTextGet(request)));
		return (
			<>
				<PlaceHead model={model} title="Requests for an account" count={countText(requestList.length, 'request')}
					lead="People asking for an account. Approving one creates its account and sends an invitation with a temporary password; the roles are chosen there." />
				<DataTable tableId="aws-auth-portal-request" rowList={requestList} rowKey={(request) => request.requestId} empty={find ? 'No request holds these words.' : 'Nobody is asking for an account.'} columnList={[
					{ key: 'email', title: 'Email', isNoWrap: true },
					{ key: 'name', title: 'Name' },
					{ key: 'note', title: 'Note' },
					{ key: 'timeCreated', title: 'Asked', isNoWrap: true, widthSample: TIME_SAMPLE, render: (request) => <Typography variant="body2" color="text.secondary" noWrap>{timeTextDisplay(request.timeCreated)}</Typography> },
					{
						key: 'action', title: '', widthMin: 190, render: (request) => (
							<RowActions slotList={[
								{ key: 'reject', width: 72, node: <Button size="small" variant="text" color="inherit" onClick={() => void model.adminRequestReject(request.requestId)}>Reject</Button> },
								{ key: 'approve', width: 96, node: <Button size="small" variant="outlined" onClick={() => model.adminFormOpen('approve', request)}>Approve…</Button> },
							]} />
						),
					},
				]} />
			</>
		);
	}

	const group = place.kind === 'role' ? admin.groupList.find((one) => one.name === place.role) : undefined;
	const userList = admin.userList
		.filter((user) => place.kind !== 'role' || (user.groupList ?? []).includes(place.role))
		.filter((user) => isFound(accountTextGet(user)));
	const title = place.kind === 'role' ? place.role : 'Every account';
	const lead = place.kind === 'role'
		? `${group ? sentenceOf(roleNoteGet(group)) || 'A role of the user pool.' : 'The user pool has no such role.'} The accounts holding it; Edit roles of an account gives the role or takes it.`
		: 'Every account of the user pool. A click opens an account; Edit roles says what it may use.';
	const emptyText = find ? 'No account holds these words.' : place.kind === 'role' ? 'No account holds this role.' : 'No account yet.';
	return (
		<>
			<PlaceHead model={model} title={title} count={countText(userList.length, 'account')} lead={lead} />
			<DataTable tableId="aws-auth-portal-account" rowList={userList} rowKey={(user) => user.userId} onRowClick={onUserOpen} empty={emptyText}
				columnList={accountColumnListGet(model, place.kind === 'role' ? place.role : '')} />
		</>
	);
});

// the title of the place, how many it shows, what it is, and reading the accounts again
const PlaceHead = observer(function PlaceHead({ model, title, count, lead }) {
	return (
		<Box sx={{ mb: 2 }}>
			<Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', minHeight: 32 }}>
				<Typography variant="h6" component="h1" noWrap sx={{ minWidth: 0 }}>{title}</Typography>
				<Typography variant="body2" color="text.secondary" noWrap sx={{ flex: 1 }}>{count}</Typography>
				<ActionButton size="small" variant="text" icon={<RefreshCw {...ICON} />} disabled={model.admin.status === 'loading'} disabledWhy="Reading" onClick={() => void model.adminLoad()}>Read again</ActionButton>
			</Stack>
			<Typography variant="body2" color="text.secondary" sx={{ maxWidth: 760, mt: 0.25 }}>{lead}</Typography>
		</Box>
	);
});

// the roles of an account as chips; the role of the place shown stands out
function RoleChipList({ roleList, roleLit = '' }) {
	if (!roleList.length) return <Typography variant="body2" color="text.disabled">none</Typography>;
	return (
		<Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
			{roleList.map((role) => <Chip key={role} size="small" label={role} variant={role === roleLit ? 'filled' : 'outlined'} color={role === roleLit ? 'primary' : 'default'} sx={{ height: 22 }} />)}
		</Box>
	);
}

function StateChip({ user }) {
	const state = accountStateGet(user);
	return <Chip size="small" label={state} color={state === 'active' ? 'success' : state === 'disabled' ? 'error' : 'warning'} variant="outlined" sx={{ height: 22 }} />;
}

function accountColumnListGet(model, roleLit) {
	return [
		{
			// who the account is: its user name (what it signs in with), and under it its name and its email
			// where the email is not the user name (an account that registered is named by its email)
			key: 'account', title: 'Account', widthSample: 'someone.long@example.com',
			render: (user) => (
				<Box sx={{ minWidth: 0 }}>
					<Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', minWidth: 0 }}>
						<Typography variant="body2" sx={{ fontWeight: 500, minWidth: 0 }} noWrap title={user.userName}>{user.userName}</Typography>
						{isSelfGet(user, model) ? <Chip size="small" label="you" sx={{ height: 18, fontSize: 11, flex: 'none' }} /> : null}
					</Stack>
					{accountSubGet(user) ? <Typography variant="caption" color="text.secondary" component="div" noWrap title={accountSubGet(user)}>{accountSubGet(user)}</Typography> : null}
				</Box>
			),
		},
		{ key: 'state', title: 'State', isNoWrap: true, widthSample: 'password reset', render: (user) => <StateChip user={user} /> },
		// two chips a line at least: an account of many roles takes a few lines, not one a role
		{ key: 'groupList', title: 'Roles', widthSample: 'account-admin  asset-service', render: (user) => <RoleChipList roleList={user.groupList ?? []} roleLit={roleLit} /> },
		{
			key: 'mfa', title: 'Second code', isNoWrap: true, widthSample: 'at sign-in, for apps  required',
			render: (user) => (
				<Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }} title={secondCodeDetailGet(user, timeTextDisplay)}>
					<span>{secondCodeTextGet(user)}</span>
					{user.isMfaRequired ? <Chip size="small" label="required" color="primary" variant="outlined" sx={{ height: 20, fontSize: 11 }} title={`required since ${timeTextDisplay(user.timeMfaRequired)}`} /> : null}
				</Stack>
			),
		},
		{ key: 'timeCreated', title: 'Created', isNoWrap: true, widthSample: TIME_SAMPLE, render: (user) => <Typography variant="body2" color="text.secondary" noWrap>{timeTextDisplay(user.timeCreated)}</Typography> },
		{
			// the buttons of a row: never narrower than they are (widthMin), whatever the reader drags
			key: 'action', title: '', widthMin: 150, render: (user) => (
				<RowActions slotList={[
					{ key: 'roles', width: 96, node: <Button size="small" variant="outlined" startIcon={<ShieldCheck size={14} aria-hidden />} onClick={() => { model.adminUserChoose(user.userId); model.adminFormOpen('edit', user); }}>Edit roles</Button> },
					{ key: 'more', node: <AccountActionMenu model={model} user={user} /> },
				]} />
			),
		},
	];
}

// ------------------------------------------------------------------ the actions of an account

// the actions of an account but its roles, as entries of a menu: those asked again end in "…"
function accountActionListGet(model, user) {
	const isSelf = isSelfGet(user, model);
	return [
		{ id: 'passwordReset', label: 'Reset the password' },
		{ id: 'sessionRevoke', label: 'End sessions' },
		{ id: 'mfaReset', label: 'Turn off MFA…', disabled: !user.isMfaEnabled && !user.isAuthenticatorSet, disabledWhy: 'It has no second code: the code at every sign-in is off, and no authenticator for apps is set up' },
		user.isMfaRequired ? { id: 'mfaUnrequire', label: 'Stop requiring MFA' } : { id: 'mfaRequire', label: 'Require MFA…' },
		user.status === 'disabled' ? { id: 'enable', label: 'Enable' } : { id: 'disable', label: 'Disable…', disabled: isSelf, disabledWhy: 'An account admin does not disable itself' },
		{ id: 'delete', label: 'Delete…', disabled: isSelf, disabledWhy: 'An account admin does not delete itself' },
	];
}

// an action of an account: asked again first (the confirming dialog), or done at once
function accountActionRun(model, user, id) {
	model.adminUserChoose(user.userId);
	if (ACCOUNT_CONFIRM_BY_ID[id]) {
		model.adminConfirmSet(id);
		return;
	}
	const action = ACCOUNT_ACTION_BY_ID[id];
	if (action) void model.adminUserAction(action.action, action.done, action.body ?? {});
}

const AccountActionMenu = observer(function AccountActionMenu({ model, user }) {
	const isPending = model.admin.action.status === 'pending';
	return (
		<ActionMenu label={`More of ${user.userName}`} icon={<Ellipsis size={16} aria-hidden />} disabled={isPending} disabledWhy="Working"
			itemList={accountActionListGet(model, user)} onChoose={(item) => accountActionRun(model, user, item.id)} />
	);
});

// an account opened: its basic things alike, its roles first (a click edits them), its actions
const AccountDialog = observer(function AccountDialog({ model, user, onClose }) {
	const isSelf = isSelfGet(user, model);
	const isPending = model.admin.action.status === 'pending';
	const roleList = user.groupList ?? [];
	const editRoles = () => {
		model.adminUserChoose(user.userId);
		model.adminFormOpen('edit', user);
	};
	return (
		<FormDialog title={`${user.userName}${isSelf ? ' (you)' : ''}`} lead={user.name || user.email || ''} width="md" onClose={onClose}>
			<FactTileGrid columnCount={2}>
				<FactTile caption="Roles" icon={<ShieldCheck size={17} aria-hidden />} tone="primary.main" isWide main={roleList.length ? roleList.join(', ') : 'none'}
					sub={roleList.length ? `${countText(roleList.length, 'role')}: what the account may use` : 'it may use nothing yet'} onClick={editRoles} actionLabel="Edit roles" />
				<FactTile caption="State" icon={<UserRound size={17} aria-hidden />} main={accountStateGet(user)}
					sub={user.status === 'disabled' ? 'it cannot sign in' : user.cognitoStatus === 'FORCE_CHANGE_PASSWORD' ? 'the first sign-in is pending' : 'it can sign in'} />
				<FactTile caption="Second code" icon={<Smartphone size={17} aria-hidden />} main={secondCodeTextGet(user)}
					sub={`${user.isAuthenticatorSet && user.timeAuthenticatorSet ? `for apps since ${timeTextDisplay(user.timeAuthenticatorSet)}; ` : ''}${user.isMfaRequired ? `required since ${timeTextDisplay(user.timeMfaRequired)}` : 'not required'}`}
					title={secondCodeDetailGet(user, timeTextDisplay)} />
				<FactTile caption="Email" icon={<Mail size={17} aria-hidden />} main={user.email || 'none'} sub={user.name ? `name: ${user.name}` : 'no name given'} />
				<FactTile caption="Created" icon={<CalendarClock size={17} aria-hidden />} main={timeTextDisplay(user.timeCreated)} sub={user.userId} title={`user id ${user.userId}`} />
			</FactTileGrid>
			<Box>
				<Typography variant="subtitle2" sx={{ mb: 1 }}>Actions</Typography>
				<Stack direction="row" sx={{ flexWrap: 'wrap', gap: 1 }}>
					<ActionButton size="small" variant="contained" icon={<ShieldCheck size={15} aria-hidden />} disabled={isPending} disabledWhy="Working" onClick={editRoles}>Edit roles</ActionButton>
					{accountActionListGet(model, user).map((item) => (
						<ActionButton key={item.id} size="small" variant="outlined" color={item.id === 'delete' ? 'error' : 'inherit'} disabled={isPending || item.disabled}
							disabledWhy={isPending ? 'Working' : item.disabledWhy} onClick={() => accountActionRun(model, user, item.id)}>{item.label}</ActionButton>
					))}
				</Stack>
			</Box>
		</FormDialog>
	);
});

// an action asked again: what it does, said of the account, and the button doing it
const AccountConfirmDialog = observer(function AccountConfirmDialog({ model }) {
	const { admin } = model;
	const confirm = ACCOUNT_CONFIRM_BY_ID[admin.confirm];
	const user = model.userSelected;
	if (!confirm || !user) return null;
	return (
		<FormDialog title={`${confirm.label}: ${user.userName}`} lead={confirm.question(user)} width="xs" actionLabel={confirm.label} actionColor="error"
			onAction={() => void model.adminUserAction(confirm.action, confirm.done, confirm.body ?? {})} onClose={() => model.adminConfirmSet('')} />
	);
});

// the forms: a new account, the roles of an account, a request approved
const AccountFormDialog = observer(function AccountFormDialog({ model }) {
	const { form, groupList } = model.admin;
	const kind = ACCOUNT_FORM_BY_KIND[form.kind];
	if (!kind) return null;
	const user = form.kind === 'edit' ? model.admin.userList.find((one) => one.userId === form.userId) : undefined;
	const isSelf = isSelfGet(user, model);
	const roleOptionList = groupList.map((group) => ({ value: group.name, label: `${group.name}${group.isAdminGroup ? ' (account admin)' : ''}`, note: roleNoteGet(group) }));
	const fieldSlot = { inputLabel: { shrink: true } };
	return (
		<FormDialog title={form.kind === 'edit' ? `Edit roles: ${form.userName}` : kind.title} lead={kind.note} width="sm"
			actionLabel={form.isPending ? 'Working…' : kind.submitLabel} isDisabled={form.isPending} actionWhy="Working"
			onAction={() => void model.adminFormSubmit()} onClose={() => model.adminFormClose()}>
			<TextField label="Email" type="email" autoFocus={form.kind === 'create'} disabled={form.kind !== 'create'} value={form.email} slotProps={fieldSlot}
				onChange={(event) => model.adminFormFieldSet('email', event.target.value)} />
			{form.kind === 'edit' ? null : (
				<TextField label="User name" placeholder="the email" helperText="What the person signs in with. Empty: the email" value={form.userName} slotProps={fieldSlot}
					onChange={(event) => model.adminFormFieldSet('userName', event.target.value)} />
			)}
			<TextField label="Name" value={form.name} slotProps={fieldSlot} onChange={(event) => model.adminFormFieldSet('name', event.target.value)} />
			<Box>
				<Typography variant="body2" color="text.secondary" sx={{ mb: 0.75 }}>Roles</Typography>
				<CheckList optionList={roleOptionList} valueList={form.groupList} onChange={(groupList_) => model.adminFormFieldSet('groupList', groupList_)} empty="The user pool has no role." />
				{isSelf ? <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 0.75 }}>This is your own account: it keeps account-admin, and its session is read anew once saved.</Typography> : null}
			</Box>
			{form.message ? <Alert severity="error">{form.message}</Alert> : null}
		</FormDialog>
	);
});
