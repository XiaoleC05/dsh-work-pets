/** 2.5D office base styles and shared tokens. Console modules export their own CSS. */
export const OFFICE_CSS = `
.wp-office-scene{color-scheme:inherit}
.wp-office-scene:focus,.wp-detail-card:focus{outline:2px solid var(--dsw-alias-brand-primary, var(--dsw-alias-state-business-primary));outline-offset:2px}
.wp-stage-host{position:relative;width:100%;margin:0 auto}
.wp-stage-frame{position:absolute;inset:0;border-radius:20px;overflow:hidden;background:linear-gradient(155deg,#fbf6ef 0%,#f2e7da 55%,#e9dccb 100%);box-shadow:0 16px 38px rgba(86,59,37,.14),0 2px 6px rgba(86,59,37,.08)}
.wp-stage-frame::after{content:'';position:absolute;inset:0;border-radius:inherit;box-shadow:inset 0 0 0 1px rgba(130,101,74,.18);pointer-events:none}
.wp-stage-art{position:absolute;inset:0;width:100%;height:100%;object-fit:fill;display:block;pointer-events:none;user-select:none}
.wp-backdrop-svg{position:absolute;inset:0;width:100%;height:100%;display:block}
.wp-stage-layer{position:absolute;inset:0;pointer-events:none}
.wp-world-item{position:absolute;inset:0;pointer-events:none}
.wp-desk-svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible;display:block}
.wp-zone-chip{position:absolute;display:inline-flex;align-items:center;gap:5px;padding:3px 8px;border-radius:999px;background:rgba(255,251,246,.86);border:1px solid rgba(120,90,62,.13);box-shadow:0 2px 8px rgba(72,49,31,.08);color:#6d5846;font-size:11px;font-weight:600;line-height:16px;letter-spacing:.02em;white-space:nowrap;pointer-events:none;transform:translateY(-50%)}
.wp-zone-dot{width:6px;height:6px;border-radius:50%;display:inline-block}
.wp-actor-button{position:absolute;background:transparent;border:0;padding:0;margin:0;border-radius:40% 40% 25% 25% / 25% 25% 12% 12%;cursor:pointer;font:inherit;color:inherit;pointer-events:auto;-webkit-tap-highlight-color:transparent}
.wp-actor-button:focus-visible{outline:2px solid var(--dsw-alias-brand-primary, var(--dsw-alias-state-business-primary));outline-offset:2px}
.wp-actor-button:hover .wp-actor-visual,.wp-actor-button[data-selected=true] .wp-actor-visual{filter:drop-shadow(0 6px 8px rgba(86,55,34,.28)) brightness(1.03)}
.wp-actor-button[data-selected=true]{outline:2px solid var(--dsw-alias-brand-primary, var(--dsw-alias-state-business-primary));outline-offset:1px;background:rgba(255,255,255,.16)}
.wp-actor-visual{position:absolute;left:50%;width:0;height:0;transform-origin:0 0;pointer-events:none;transition:filter 160ms ease}
.wp-actor-travel{position:absolute;left:0;bottom:0;width:0;height:0;transform-origin:0 0;animation-play-state:var(--wp-play,running)}
.wp-actor-travel[data-wait-badge]::after{content:'';position:absolute;left:18px;bottom:77px;width:20px;height:20px;border-radius:50%;pointer-events:auto}
.wp-actor-art{position:absolute;bottom:0;object-fit:contain;object-position:center bottom;display:block;pointer-events:none;user-select:none;transform-origin:50% 94%}
.wp-actor-art[data-motion="think"]{animation:wp-painted-think 2.8s ease-in-out infinite}
.wp-actor-art[data-motion="read"]{animation:wp-painted-read 3.4s ease-in-out infinite}
.wp-actor-art[data-motion="write"]{animation:wp-painted-type 1.35s ease-in-out infinite}
.wp-actor-art[data-motion="terminal"]{animation:wp-painted-type 1s ease-in-out infinite}
.wp-actor-art[data-motion="net"]{animation:wp-painted-scan 2.6s ease-in-out infinite}
.wp-actor-art[data-motion="work"]{animation:wp-painted-work 1.9s ease-in-out infinite}
.wp-actor-art[data-motion="wait"]{animation:wp-painted-wait 2.5s ease-in-out infinite}
.wp-actor-label{position:absolute;display:inline-flex;align-items:center;box-sizing:border-box;gap:5px;padding:2px 8px;border-radius:999px;background:rgba(255,252,247,.94);border:1px solid rgba(108,80,56,.14);box-shadow:0 2px 7px rgba(66,44,28,.13);color:#4f3c2e;font-size:11px;font-weight:600;line-height:16px;white-space:nowrap;pointer-events:auto}
.wp-actor-label-text{overflow:hidden;text-overflow:ellipsis}
.wp-actor-state{width:6px;height:6px;border-radius:50%;flex:none}
.wp-clay{position:absolute;left:-44px;bottom:0;display:block;width:88px;height:112px;pointer-events:none;filter:drop-shadow(0 4px 5px rgba(80,52,32,.16))}
.wp-clay-shadow{position:absolute;left:13px;bottom:-2px;width:62px;height:16px;border-radius:50%;background:radial-gradient(ellipse at center,rgba(74,50,32,.32),rgba(74,50,32,0) 70%);z-index:0}
.wp-clay-body{position:absolute;left:18px;bottom:8px;width:52px;height:58px;border-radius:48% 48% 42% 42% / 42% 42% 58% 58%;background:radial-gradient(circle at 36% 24%,var(--wp-fur-light),var(--wp-fur) 58%,var(--wp-fur-dark));box-shadow:inset -5px -7px 10px rgba(50,30,18,.15),inset 4px 4px 8px rgba(255,255,255,.22);z-index:1}
.wp-clay-belly{position:absolute;left:15px;bottom:7px;width:22px;height:31px;border-radius:50%;background:var(--wp-belly);opacity:.88}
.wp-clay-head{position:absolute;left:7px;bottom:48px;width:74px;height:58px;border-radius:50% 50% 46% 46% / 52% 52% 48% 48%;background:radial-gradient(circle at 36% 24%,var(--wp-fur-light),var(--wp-fur) 65%,var(--wp-fur-dark));box-shadow:inset -6px -8px 10px rgba(50,30,18,.12),inset 4px 4px 8px rgba(255,255,255,.26);z-index:2}
.wp-clay-ear{position:absolute;top:-5px;width:20px;height:22px;border-radius:50%;background:var(--wp-fur-dark);box-shadow:inset 0 2px 4px rgba(255,255,255,.2)}
.wp-clay-ear-a{left:6px}.wp-clay-ear-b{right:6px}
.wp-clay-eye{position:absolute;top:26px;width:6px;height:8px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#fff 0 14%,var(--wp-ink) 20%);z-index:2;animation:wp-blink 5.6s ease-in-out infinite}
.wp-clay-eye-a{left:18px}.wp-clay-eye-b{right:18px}
.wp-clay-muzzle{position:absolute;left:22px;bottom:8px;width:30px;height:19px;border-radius:50%;background:var(--wp-belly);opacity:.96;z-index:1}
.wp-clay-nose{position:absolute;left:10px;top:4px;width:10px;height:6px;border-radius:50%;background:var(--wp-ink);opacity:.82}
.wp-clay-cheek{position:absolute;bottom:17px;width:10px;height:6px;border-radius:50%;background:rgba(226,112,92,.36);z-index:2}
.wp-clay-cheek-a{left:6px}.wp-clay-cheek-b{right:6px}
.wp-clay-scarf{position:absolute;left:15px;bottom:44px;width:58px;height:13px;border-radius:8px;background:linear-gradient(180deg,rgba(255,255,255,.22),rgba(255,255,255,0) 40%),var(--wp-accent);box-shadow:inset 0 -3px 4px rgba(65,28,20,.2),0 2px 3px rgba(65,38,22,.18);z-index:3}
.wp-clay-scarf::after{content:'';position:absolute;right:5px;bottom:-10px;width:10px;height:16px;border-radius:4px;background:var(--wp-accent);transform:rotate(-8deg);box-shadow:inset -2px -2px 3px rgba(65,28,20,.18)}
.wp-clay-paw{position:absolute;bottom:24px;width:15px;height:11px;border-radius:50%;background:var(--wp-fur-dark);z-index:3}
.wp-clay-paw-a{left:12px}.wp-clay-paw-b{right:12px}
.wp-clay-prop{display:none;position:absolute;left:19px;bottom:31px;width:50px;height:26px;border-radius:6px;border:2px solid #d9c2a8;background:linear-gradient(90deg,#fff9ee 0 48%,#d9c8b4 49% 51%,#fff9ee 52% 100%);box-shadow:0 3px 5px rgba(70,45,25,.16);z-index:4;transform:rotate(-2deg)}
.wp-clay-bubble{display:none;position:absolute;right:-2px;top:-6px;min-width:22px;height:22px;padding:0 5px;box-sizing:border-box;border-radius:12px;border:2px solid #fff8ef;background:#ee8a3c;color:#fff;font-size:14px;font-weight:800;line-height:18px;text-align:center;box-shadow:0 3px 6px rgba(84,45,20,.22);z-index:5}
.wp-clay[data-species="fox"] .wp-clay-ear{border-radius:5px 70% 5px 70%;transform:rotate(42deg);top:-2px;width:22px;height:24px}
.wp-clay[data-species="owl"] .wp-clay-ear{width:24px;height:24px;top:-7px}
.wp-clay[data-species="frog"] .wp-clay-ear{width:16px;height:16px;top:-5px;background:var(--wp-fur)}
.wp-clay[data-species="duck"] .wp-clay-ear{width:14px;height:14px;top:0}
.wp-clay[data-action="think"] .wp-clay-head{animation:wp-think 2.4s ease-in-out infinite}
.wp-clay[data-action="think"] .wp-clay-bubble{display:block;background:#fffaf0;color:#8a6a52;border-color:#ead8c4;animation:wp-bubble 2.2s ease-in-out infinite}
.wp-clay[data-action="wait"] .wp-clay-bubble{display:block;animation:wp-bubble 1.25s ease-in-out infinite}
.wp-clay[data-action="wait"] .wp-clay-head{animation:wp-wait-head 1.6s ease-in-out infinite}
.wp-clay[data-action="read"] .wp-clay-prop{display:block}
.wp-clay[data-action="read"] .wp-clay-head{animation:wp-read 2.8s ease-in-out infinite}
.wp-clay[data-action="write"] .wp-clay-paw-a,.wp-clay[data-action="terminal"] .wp-clay-paw-a{animation:wp-type 360ms ease-in-out infinite alternate}
.wp-clay[data-action="write"] .wp-clay-paw-b,.wp-clay[data-action="terminal"] .wp-clay-paw-b{animation:wp-type 360ms ease-in-out 180ms infinite alternate}
.wp-clay[data-action="write"] .wp-clay-head,.wp-clay[data-action="terminal"] .wp-clay-head{animation:wp-nod 1.2s ease-in-out infinite}
.wp-clay[data-action="net"] .wp-clay-head{animation:wp-net 1.8s ease-in-out infinite}
.wp-clay[data-action="work"] .wp-clay-body{animation:wp-bob 1.8s ease-in-out infinite}
.wp-clay[data-action="cheer"] .wp-clay-head{animation:wp-cheer-head .56s ease-out 1 both}
.wp-clay[data-action="fail"] .wp-clay-head{animation:wp-fail-head .56s ease-out 1 both}
.wp-clay[data-action="fail"] .wp-clay-body{filter:saturate(.86)}
.wp-clay,.wp-clay *,.wp-actor-travel,.wp-actor-art[data-motion]{animation-play-state:var(--wp-play,running)}
.wp-door:hover,.wp-overflow-button:hover,.wp-session-button:hover,.wp-session-button:focus-visible,.wp-start-button:hover{background:var(--dsw-alias-interactive-bg-hover, var(--dsw-alias-bg-hover))!important}
.wp-door:focus-visible,.wp-overflow-button:focus-visible{outline:2px solid var(--dsw-alias-brand-primary, var(--dsw-alias-state-business-primary));outline-offset:2px}
.wp-door[aria-pressed=true]{background:var(--dsw-alias-interactive-bg-hover, var(--dsw-alias-bg-hover))!important;color:var(--dsw-alias-brand-primary, var(--dsw-alias-state-business-primary))!important}
.wp-session-button:hover{filter:brightness(.98)}
@keyframes wp-cheer{0%,100%{transform:translateY(0)}32%{transform:translateY(-13px)}58%{transform:translateY(2px) scaleY(.96)}78%{transform:translateY(-4px)}}
@keyframes wp-fail{0%,100%{transform:translateY(0) rotate(0)}42%{transform:translateY(5px) rotate(-2deg)}72%{transform:translateY(2px) rotate(1deg)}}
@keyframes wp-think{0%,100%{transform:rotate(0) translateY(0)}50%{transform:rotate(-3deg) translateY(-1px)}}
@keyframes wp-wait-head{0%,100%{transform:rotate(0)}50%{transform:rotate(3deg)}}
@keyframes wp-read{0%,100%{transform:translateY(0)}50%{transform:translateY(1.5px)}}
@keyframes wp-nod{0%,100%{transform:translateY(0)}50%{transform:translateY(1.6px)}}
@keyframes wp-type{from{transform:translateY(0)}to{transform:translateY(-3px)}}
@keyframes wp-net{0%,100%{transform:rotate(-2deg)}50%{transform:rotate(2deg)}}
@keyframes wp-bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-2px)}}
@keyframes wp-bubble{0%,100%{transform:translateY(0) scale(1)}50%{transform:translateY(-2px) scale(1.06)}}
@keyframes wp-blink{0%,94%,100%{transform:scaleY(1)}97%{transform:scaleY(.12)}}
@keyframes wp-cheer-head{0%,100%{transform:translateY(0) rotate(0)}45%{transform:translateY(-4px) rotate(3deg)}}
@keyframes wp-fail-head{0%,100%{transform:translateY(0) rotate(0)}50%{transform:translateY(4px) rotate(-4deg)}}
@keyframes wp-painted-think{44%,64%{transform:rotate(-3deg) scaleY(1.025)}}
@keyframes wp-painted-read{38%,58%{transform:rotate(1.8deg) scaleY(.975)}76%{transform:rotate(-.8deg)}}
@keyframes wp-painted-type{28%,76%{transform:scale(1.025,.974)}50%{transform:translateY(-1px)}}
@keyframes wp-painted-scan{28%{transform:rotate(3.4deg)}68%{transform:rotate(-2.8deg)}}
@keyframes wp-painted-work{50%{transform:scale(.985,1.035)}}
@keyframes wp-painted-wait{20%,42%{transform:rotate(-2deg)}32%{transform:rotate(2deg)}}
@media(pointer:coarse){.wp-door{min-width:44px!important;min-height:44px!important}}
@media(prefers-reduced-motion:reduce){.wp-clay,.wp-clay *,.wp-actor-travel,.wp-actor-art[data-motion]{animation:none!important}.wp-actor-visual{transition:none!important}.wp-door{transition:none!important}}

.wp-stage-foreground{position:absolute;inset:0;width:100%;height:100%;object-fit:fill;display:block;pointer-events:none;user-select:none;z-index:94}
.wp-zone-chip{z-index:96}
.wp-office-console-head{display:flex;align-items:flex-start;gap:8px;min-width:0;max-width:620px;margin:0 auto 8px}
.wp-office-console-head .wp-duty-bar{flex:1 1 auto;min-width:0}
.wp-office-console-head .wp-shortcut-trigger{margin-top:2px}
.wp-office-visually-hidden{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
@media(forced-colors:active){.wp-stage-frame,.wp-stage-frame *,.wp-clay,.wp-clay *,.wp-actor-art,.wp-desk-art,.wp-zone-chip,.wp-stage-foreground{forced-color-adjust:none}}
`
