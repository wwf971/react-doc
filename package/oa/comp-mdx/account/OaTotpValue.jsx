import { useEffect, useState } from 'react';
import { Check, Copy } from '../../../../main/frontend/UICommon.js';
import { oaTotpCodeAt, oaTotpCodeText } from './oa-totp.js';

// The one-time code of an account, read (AccountData.js: its field otpKey, ReadValue): the code of now,
// in two halves, a ring emptying as its period runs out, and the button copying it. The key itself is
// never shown on the card read. It is computed again every second while it is drawn.
export function OaTotpValue({ value, label }) {
	const [now, nowSet] = useState({ code: '', secondLeft: 0, period: 30, message: '' });
	const [isCopied, isCopiedSet] = useState(false);
	useEffect(() => {
		let isLive = true;
		const tick = async () => {
			const result = await oaTotpCodeAt(value);
			if (!isLive) return;
			nowSet(result.code === 0 ? { ...result.data, message: '' } : { code: '', secondLeft: 0, period: 30, message: result.message });
		};
		void tick();
		const timer = setInterval(() => void tick(), 1000);
		return () => {
			isLive = false;
			clearInterval(timer);
		};
	}, [value]);
	if (now.message) return <span className="oa-card-code oa-totp-problem" title={now.message}>Not read as a key</span>;
	const fraction = now.period ? now.secondLeft / now.period : 0;
	const copy = async (event) => {
		event.stopPropagation();
		try {
			await navigator.clipboard.writeText(now.code);
			isCopiedSet(true);
			setTimeout(() => isCopiedSet(false), 1200);
		} catch {
			// a page without the clipboard: the code is there to read
		}
	};
	return (
		<span className="oa-totp" data-ending={now.secondLeft <= 5 ? '' : undefined}>
			<span className="oa-card-code oa-totp-code" aria-label={`${label}: ${now.code}, ${now.secondLeft} seconds left`}>{now.code ? oaTotpCodeText(now.code) : '··· ···'}</span>
			<svg className="oa-totp-ring" viewBox="0 0 20 20" aria-hidden="true" focusable="false">
				<circle cx="10" cy="10" r="7" fill="none" strokeWidth="2.6" className="oa-totp-ring-track" />
				<circle cx="10" cy="10" r="7" fill="none" strokeWidth="2.6" className="oa-totp-ring-left" pathLength="100" strokeDasharray={`${Math.round(fraction * 100)} 100`} transform="rotate(-90 10 10)" />
			</svg>
			<button type="button" className="oa-card-copy nodrag" title={`Copy the code (${now.secondLeft} s left)`} aria-label="Copy the one-time code" onClick={copy}>
				{isCopied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
			</button>
		</span>
	);
}
