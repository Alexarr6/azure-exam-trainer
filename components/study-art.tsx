export function StudyArt() {
  return (
    <svg viewBox="0 0 430 280" className="study-art" aria-hidden="true" fill="none">
      <defs>
        <linearGradient id="sheet" x2="0.8" y2="1">
          <stop stopColor="white" /><stop offset="1" stopColor="#e2ecff" />
        </linearGradient>
        <linearGradient id="back" x2="0.4" y2="1">
          <stop stopColor="#97b9ff" /><stop offset="1" stopColor="#4373f9" />
        </linearGradient>
        <linearGradient id="badge" x1="0" x2=".8" y2="1">
          <stop stopColor="#99ffdf" /><stop offset="1" stopColor="#26dba4" />
        </linearGradient>
        <filter id="shade" x="-60%" y="-50%" width="220%" height="220%">
          <feDropShadow dx="3" dy="13" stdDeviation="9" floodColor="#142777" floodOpacity=".33"/>
        </filter>
      </defs>
      <ellipse cx="227" cy="147" rx="194" ry="76" stroke="#96b9ff" strokeOpacity=".7" strokeDasharray="5 6" transform="rotate(-20 227 147)" />
      <path d="M92 174c-18-20-20-48-4-70 15-21 45-19 59-4 14 15 3 35-12 30-22-9 2-59 46-78" stroke="#93c5ff" strokeWidth="2" strokeDasharray="4 5"/>
      <g transform="rotate(-14 194 147)" filter="url(#shade)">
        <rect x="114" y="46" width="157" height="191" rx="16" fill="#6a96fb" stroke="#b3ceff" strokeWidth="2" />
        <path d="M136 74h78m-78 20h111m-111 21h111m-111 21h86" stroke="#cae0ff" strokeWidth="6" strokeLinecap="round" />
      </g>
      <g transform="rotate(15 254 137)" filter="url(#shade)">
        <rect x="182" y="36" width="157" height="193" rx="16" fill="url(#back)" stroke="#bfd3ff" strokeWidth="2"/>
        <path d="M210 59h102m-102 21h102m-102 21h102" stroke="#c5dbff" strokeWidth="6" strokeLinecap="round"/>
      </g>
      <g transform="rotate(5 231 136)" filter="url(#shade)">
        <path d="M153 48q0-15 15-15h104l41 40v144q0 15-15 15H168q-15 0-15-15Z" fill="#b5cbff"/>
        <path d="M153 45q0-15 15-15h104l41 40v143q0 15-15 15H168q-15 0-15-15Z" fill="url(#sheet)"/>
        <path d="M272 30v28q0 12 12 12h29" fill="#b1caff"/>
        <path d="M178 56h54" stroke="#315be5" strokeWidth="9" strokeLinecap="round" />
        <path d="M178 78h92m-92 10h70" stroke="#a9bfef" strokeWidth="5" strokeLinecap="round" />
        {[110,144,178].map((y,i) => (
          <g key={y}>
            <rect x="171" y={y} width="122" height="25" rx="6" fill={i===1?'#d7f8ee':'#fff'} stroke={i===1?'#1ec595':'#cbdcff'} strokeWidth="1.5"/>
            <circle cx="185" cy={y+12.5} r="5.6" fill={i===1?'#08ac88':'#dde6ff'} />
            {i===1 && <path d="m182 157 2 2 4-5" stroke="white" strokeWidth="1.5"/>}
            <path d={i===1?'M199 157h69':i===0?'M199 123h53':'M199 191h65'} stroke={i===1?'#16af8e':'#acbfe5'} strokeWidth="5.5" strokeLinecap="round"/>
          </g>
        ))}
      </g>
      <g transform="rotate(-10 314 189)" filter="url(#shade)">
        <circle cx="314" cy="192" r="37" fill="#11ae9b"/>
        <circle cx="314" cy="188" r="37" fill="url(#badge)" stroke="#b8ffe6" strokeWidth="2.5"/>
        <path d="m297 187 12 13 23-25" stroke="#075855" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round"/>
      </g>
      <g fill="#ffdc75">
        <path d="M95 27q2 19 20 21-18 2-20 21-2-19-20-21 18-2 20-21"/>
        <path d="M365 95q1 14 15 16-14 2-15 16-2-14-16-16 14-2 16-16"/>
      </g>
      <path d="M79 205q2 11 13 13-11 2-13 13-2-11-13-13 11-2 13-13" fill="#abfff3"/>
      <circle cx="358" cy="55" r="4" fill="white"/><circle cx="59" cy="149" r="4" fill="#87eaff"/>
    </svg>
  );
}
