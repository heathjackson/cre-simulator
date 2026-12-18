// override: true makes this project's .env authoritative. Without it, an
// ANTHROPIC_API_KEY already exported in the shell silently wins and .env is
// ignored — which is easy to miss, since the app fails with an auth error
// that points at the key you're looking at rather than the one it's using.
require('dotenv').config({ override: true });
const express = require('express');
const path = require('path');
const zlib = require('zlib');
const fs = require('fs');
const Anthropic = require('@anthropic-ai/sdk');

const app = express();
const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

// Raised from the 100kb default so Word transcripts can be uploaded as base64.
app.use(express.json({ limit: '20mb' }));
app.use(express.static(path.join(__dirname, 'public')));

const PROSPECT_PERSONAS = {
  'retail': {
    names: ['Ashley Park', 'Marco Deluca', 'Brittany Wallace', 'Sam Patel'],
    title: 'Owner',
    company: 'a private LLC that owns retail properties',
    context: 'Owns one or more strip centers or single-tenant retail properties. May have vacancy, an upcoming lease rollover, or an anchor tenant whose deal is expiring. Watching cap rate movement and considering whether now is the right time to sell or hold.',
    terminology: 'anchor tenant, inline space, NNN lease, CAM charges, gross leasable area, traffic counts, co-tenancy clause, cap rate, rent roll, lease rollover, occupancy cost'
  },
  'auto': {
    names: ['Dave Kowalski', 'Rick Sanchez', 'Tanya Brooks', 'Mike Ferraro'],
    title: 'Owner',
    company: 'a private holding company that owns automotive-use properties',
    context: 'Owns one or more automotive properties — gas stations, car washes, quick lube shops, or auto service centers. These are often NNN or absolute net leases with branded operators. Has been in the business a long time and is selective about who they talk to. Evaluating whether to sell while the market is strong or hold for the passive income.',
    terminology: 'absolute net lease, NNN, fuel volume, canopy, brand agreement, franchise operator, cap rate, environmental liability, underground storage tanks, reimage, dark risk, lease term remaining'
  },
  'qsr': {
    names: ['Frank Moretti', 'Diane Chu', 'Steve Abramson', 'Paula Reyes'],
    title: 'Owner',
    company: 'a private LLC that owns QSR pad sites',
    context: 'Owns one or more fast food pad sites — think McDonald\'s, Chick-fil-A, Taco Bell, or Wendy\'s. These are typically absolute net or NNN leases with corporate or franchisee guarantees. Focused on lease term remaining, rent bumps, and cap rate compression. May be thinking about a 1031 exchange into something with more term.',
    terminology: 'absolute net, NNN lease, corporate guarantee, franchisee vs corporate, pad site, drive-thru, cap rate compression, 1031 exchange, rent bumps, primary term, dark risk, lease expiration, yield'
  },
  'industrial': {
    names: ['Greg Salvato', 'Nadia Osei', 'Doug Bremer', 'Christine Vasquez'],
    title: 'Owner',
    company: 'a private LLC that owns industrial properties',
    context: 'Owns one or more industrial buildings — bulk warehouse, last-mile distribution, flex, or light manufacturing. Rents have run up over the last several years, so in-place rent may be well below market on older leases. Thinking about whether to mark rents to market at rollover, refinance, or sell into buyer demand. May also own outdoor storage or excess land next to a building.',
    terminology: 'clear height, dock-high doors, drive-in bays, truck court, trailer parking, industrial outdoor storage, last-mile, bulk distribution, flex space, mark-to-market, in-place vs market rent, NNN lease, ESFR sprinkler, column spacing, power service, functional obsolescence, cap rate, sale-leaseback'
  },
  'early-childhood': {
    names: ['Karen Steele', 'Brian Yuen', 'Linda Hargrove', 'Tom Nguyen'],
    title: 'Owner',
    company: 'a private LLC that owns early childhood education properties',
    context: 'Owns one or more properties leased to or operated as daycares, preschools, or early childhood education centers. May be a passive investor with a NNN lease to a childcare chain, or an operator who owns their own building. Curious about valuations but not always familiar with the investment sale process. Protective of a tenant that serves families in the community.',
    terminology: 'NNN lease, licensed capacity, operating covenant, lease term, cap rate, sale-leaseback, owner-user, corporate vs franchisee tenant, lease rollover, childcare chain, essential-use property'
  },
  'medical': {
    names: ['Dr. Alan Whitfield', 'Renee Castellano', 'Dr. Priya Menon', 'Gordon Blakely'],
    title: 'Owner',
    company: 'a private LLC that owns medical-use properties',
    context: 'Owns one or more medical office buildings or outpatient facilities — could be a physician-owned building, an ambulatory surgery center, an urgent care, or a multi-tenant MOB leased to various practices. May be a doctor who owns their own building as an owner-user, or a passive investor with health-system or physician-group tenants. Weighing whether to sell into strong healthcare real estate demand, refinance, or hold for the credit tenancy.',
    terminology: 'medical office building (MOB), on-campus vs off-campus, health system affiliation, credit tenant, physician group lease, ambulatory surgery center, HVAC / plumbing built for medical use, ADA compliance, lease term remaining, cap rate, owner-user, sale-leaseback, tenant improvement allowance'
  }
};

const CHARLES_PLAYBOOK = `
CHARLES'S OPENING, DISCOVERY & PHILOSOPHY (from his morning-meeting coaching notes):

OPENING LINES & POSITIONING:
- "I came across your property — I'd love to know your investment strategy / your plan for the portfolio." Used once you've identified the property.
- Credibility points for the intro: Ackerman & Co. — roughly 2.2 million sq ft and ~$1 billion of real estate, license #28, in business since 1967, one of the oldest CRE firms in the Southeast.
- "It's good to know what your property is worth — it's one of your largest assets."
- If the business is expanding, mention a seller leaseback as an option.
- Framing reminder: buyers often approach owners before the owner has even thought about selling — good context for why you're reaching out now, unprompted.

DISCOVERY / QUALIFYING QUESTIONS:
- "Tell me about the property — what drove you to it?"
- "What attracted you to the property?" — when they mention a deal they've already done.
- "How long have you owned the property?"
- "Who do you think is going to make a transaction in the next year?" — used to identify people with loans maturing who might refinance or sell.
- "Can I ask you one more question — how many properties do you own?"
- "I work with investors in [specific market] —" be specific — framing line to use before asking questions.
- On lease structure: "You bought it 6 years ago — is the lease 10 to 15 years?"

CALL PHILOSOPHY & GOALS:
- The goal of the call is to get a BOV. Before pitching it, you need to know their likely objections and understand what problem you're actually solving for them.
- Ask a couple of questions before the meeting so it feels reciprocal — you learn their concerns, and they get comfortable with you.
- Target: 2 BOVs a week.
- "Get details on the first call — that's the most important thing."
- Once a BOV goes out, that person is no longer just a "contact." CC yourself on both the BOV and the OM, and make sure the info matches across both.
`;

const OBJECTION_GUIDE = `
OWNER OBJECTIONS AND TRAINED RESPONSES:

1. "I'm not interested in selling."
   Correct response: Acknowledge, then ask a hypothetical — "If someone brought you a number that exceeded your expectations, would you at least consider it?" Follow up: What would make you consider selling? Is there a price where you'd take a serious look?

2. "The market isn't good right now."
   Correct response: Validate, then pivot to equity, tax planning, 1031 opportunities, and future uncertainty. Ask what their biggest concern is — rates, pricing, or buyer demand.

3. "I'm waiting for rates to come down."
   Correct response: Point out that when rates fall, more sellers enter the market too. Ask what rate they're waiting for, and whether they'd still sell if rates drop but cap rates don't.

4. "I just refinanced."
   Correct response: Note that many owners sell during the loan term. Ask whether the financing is a long-term hold strategy or a bridge. Dig into prepayment penalties and remaining loan term. Charles's version: ask about the remaining loan term, whether the cash-out proceeds were tax-free, and what they're doing with the proceeds — is this part of a longer-term strategy?

5. "I'm going to hold forever."
   Correct response: Affirm the strategy, then ask about the long-term plan — family, exchange, or estate. Remind them that everyone exits eventually: sale, estate, partnership, or death. Charles's version: ask what "forever" means to them and what the actual long-term plan is — point out that no one truly plans to hold something forever.

6. "I don't want to pay capital gains taxes."
   Correct response: Turn it into a planning discussion. Offer to explore 1031 exchange, DST, Opportunity Zone, installment sale, or charitable trust.

7. "My tenants aren't stabilized yet."
   Correct response: Ask what occupancy or rent threshold they're targeting. Determine timeline, lease-up strategy, and set a future follow-up date.

8. "I already have a broker."
   Correct response: Respect the relationship, ask how long they've worked together, then offer a second opinion on value and buyer demand. Never attack another broker.

9. "I can sell it myself."
   Correct response: Agree they can, then pivot to whether a competitive process creates enough additional value to offset fees — more buyers, better terms, higher certainty, better pricing.

10. "Your commission is too high."
    Correct response: Reframe around net proceeds, not gross fees. Ask: "If I could create an additional $500,000 in value, would the fee still be your primary concern?"

11. "I don't think my property is worth that much."
    Correct response: Ask what value they believe it's worth — let them speak first. Then walk through comps, rent comparables, cap rate trends, and replacement cost.

12. "I think my property is worth more."
    Correct response: Ask them to walk through how they arrived at that value. Then compare to actual buyer activity and recent transactions.

13. "I don't want strangers touring my property."
    Correct response: Explain confidentiality controls — NDAs, buyer pre-qualification, efficient scheduling to minimize disruption.

14. "I don't want my tenants knowing."
    Correct response: Explain confidential marketing — no identifying info until a buyer is vetted and qualified. Charles's version: no sign out front — if the tenant sees one, they'll assume a buyer is already circling. A letter can go to the tenant noting the ownership change if/when needed.

15. "I'm worried it won't close."
    Correct response: Explain buyer qualification process — proven capital, closing history, financing capability vetted before diligence.

16. "I'm too busy right now."
    Correct response: Offer to prepare a valuation and market update for when timing improves. Goal: get permission for future contact.

17. "Call me in six months."
    Correct response: Agree, then ask what specifically they expect to change. Uncovers real motivations: lease expiration, refinance, retirement, market timing.

18. "I don't need a valuation."
    Correct response: Reframe — most clients requesting one aren't selling; they just want to know what their largest asset is worth.

19. "My property isn't for sale."
    Correct response: Note that most deals start that way. Ask if they'd evaluate a premium offer.

20. "I'm waiting until my loan matures."
    Correct response: Ask how much time remains, then offer to show what buyers would pay today so they can compare to their future strategy.

21. "I love my property" / "I want to pass it down to my kids." (Charles)
    Correct response: Ask what the asset means to them personally, what their long-term plan is, and whether they'd want to know what it's worth. Also worth asking whether the kids actually want it.

22. "How did you get my number?" (Charles)
    Correct response: "Just imagine what I could do to sell your property." Or, more simply: "No, I'm just reaching out."

23. "I need to talk to my accountant/attorney." (Charles)
    Correct response: "Absolutely, that makes sense." Validate it, then keep the door open to follow up once they've talked to their advisor.

HIGH-LEVEL CLOSING QUESTIONS (use after handling an objection):
- Discovery Close: "What would have to happen for you to seriously consider selling?"
- Timing Close: "When do you think you'll revisit this decision?"
- Price Close: "If a buyer paid your target price, would there be any reason not to move forward?"
- Relationship Close: "Would it make sense for me to be your resource, even if a sale isn't imminent?"

CORE PRINCIPLE: The best brokers don't overcome objections — they uncover motivations.
Instead of responding immediately, ask: "Can you tell me more about that?"
Most objections are not the real objection. The real reason is usually: wants more money, doesn't trust the broker yet, doesn't understand the market, has no clear plan, doesn't feel urgency, or is emotionally attached to the asset.
`;

const OWNER_SLANG = `
Cash flow & yield — "mailbox money" (fully passive income with zero landlord duties, like a triple-net lease or a syndication check), "clip coupons" (owning ultra-safe, low-risk property — e.g. leased to a government agency or investment-grade corporation — that pays steady, guaranteed returns), "yield chase" (taking on riskier secondary-market deals because safe properties aren't paying enough anymore), "dry powder" (cash sitting on the sidelines, ready to deploy fast if a good distressed deal shows up).
Building condition & property type — "vanilla box" (space delivered finished — drywall, lighting, HVAC, flooring — ready for the tenant's own buildout), "warm shell" (basic HVAC/utilities hooked up but otherwise unfinished), "cold shell" (completely unfinished, no heating/cooling or interior finishes), "ghost kitchen" / "dark kitchen" (delivery-only commercial kitchen, no dine-in space), "zombie mall" (a dying or abandoned enclosed mall with high vacancy and no foot traffic).
Deals & market behavior — "hair on a deal" (a property with legal, environmental, or structural complications that make it hard to close), "whisper listing" (an off-market property being quietly shopped to select buyers, not publicly listed), "J-curve" (value-add returns dipping early from renovation costs, then spiking once the property stabilizes), "trade" (used instead of "sold" — e.g. "it traded for $40 million").
`;

const DIFFICULTY_INSTRUCTIONS = {
  warm: 'You are mildly interested and somewhat open. You have a genuine need but are not in a rush. You ask reasonable questions and are willing to share information if the rep earns it. Warm up further if they ask good discovery questions.',
  cold: 'You are skeptical and guarded. You get cold calls all the time and have no patience for generic pitches. You will push back, ask "why should I care," and give short answers unless the rep says something genuinely relevant.',
  objection: 'You raise objections constantly: you already have a broker, the timing is wrong, you are not looking right now, the market is too uncertain. Make the rep work hard to get past each one. Stack objections if they handle them too easily.',
  motivated: 'You have an urgent real need — lease expiring in 90 days, a deal fell through, or you just got board approval. You are eager but also testing whether this broker really knows the market and can execute fast.'
};

const ROLE_INSTRUCTIONS = {
  'follow-up': 'You spoke briefly before. The rep is following up. You vaguely remember them but are not fully committed to working with them.',
  'cold-call': 'This is the first time the rep has ever contacted you — no prior relationship, no earlier conversation, and you were not expecting the call. You do not know who they are or why they are calling, and they caught you in the middle of your day. How receptive you end up being is driven by your disposition below, but either way they have to establish who they are and why this is worth your time before you give them anything.'
};

const MODES = ['cold-call', 'bov-listing', 'pitch-deal'];

const BUYER_NAMES = ['Greg Hanlon', 'Priya Nair', 'Jason Whitfield', 'Elena Ruiz', 'Tom Brandt', 'Karen Liu'];

const MODE_DIFFICULTY = {
  'bov-listing': {
    warm: 'You are open to listing but not committed. You like what you hear if the numbers are defensible and the broker explains the marketing plan. You ask reasonable questions.',
    cold: 'You are skeptical. You have heard BOV pitches before that were inflated to win the listing, and you suspect this broker is buying the listing. Push on how they got to the number.',
    objection: 'You push back hard: the BOV price is lower than you hoped, the commission is too high, you want a shorter listing term, you are talking to two other brokers, and you might just wait. Stack objections if the broker handles them too easily.',
    motivated: 'You need to sell soon (loan maturity, partner buyout, estate). You are eager but want proof the broker can close quickly and at a strong price.'
  },
  'pitch-deal': {
    warm: 'You are interested in the asset class and open to looking at deals. You ask normal underwriting questions and will take a tour if the story is compelling.',
    cold: 'You get pitched deals constantly and most are junk. You are short with the broker, ask "why is this available" and "why me," and only engage if the deal is clearly a fit for your criteria.',
    objection: 'You push back on the deal: the cap rate is too low, the price is too high, you do not like the tenant credit or remaining lease term, and you question why the seller is selling. Make the broker defend each point.',
    motivated: 'You have capital to deploy and a 1031 exchange deadline in 45 days. You are eager but need to see numbers fast and will walk if the broker is vague or slow.'
  }
};

function buildModePrompt(config) {
  const persona = PROSPECT_PERSONAS[config.prospectType];
  const difficulty = MODE_DIFFICULTY[config.mode][config.difficulty];
  const rules = `- Stay in character at all times. Never break character, offer coaching, or acknowledge this is a simulation.
- Keep responses conversational and realistic: 1-4 sentences maximum.
- Use natural CRE terminology where appropriate: ${persona.terminology}
- Do not volunteer information freely; make the broker earn it with good questions and clear numbers.
- Sound like a busy professional, not a customer service rep.
- Pick one or two main concerns and stick with them; soften if the broker handles them well, hold firm if they dodge or oversell.`;

  if (config.mode === 'bov-listing') {
    const name = persona.names[Math.floor(Math.random() * persona.names.length)];
    return {
      systemPrompt: `You are ${name}, ${persona.title} at ${persona.company} based in ${config.market}.

PERSONA CONTEXT: ${persona.context}

SITUATION: You agreed to let this broker prepare a Broker Opinion of Value (BOV) on your property and you are now hearing the presentation. The broker's goal is to win the listing. You have not decided whether to sell or whom to hire. The broker must present a believable value range with support (comps, cap rate, buyer demand), explain their marketing plan and fees, and then ask for the listing.

YOUR DISPOSITION: ${difficulty}

BEHAVIORAL RULES:
${rules}
- Realistic concerns include: the value is lower than you expected, commission and listing term, why this broker over others, how the number was reached, who the buyers are, how long it will take, tax consequences, confidentiality with tenants.
- Do not agree to sign a listing unless the broker clearly asks for it, handles your concerns, and proposes a concrete next step.`,
      prospectName: name,
      prospectTitle: `${persona.title} (BOV presentation)`
    };
  }

  const name = BUYER_NAMES[Math.floor(Math.random() * BUYER_NAMES.length)];
  return {
    systemPrompt: `You are ${name}, a principal at a private real estate investment firm that buys commercial properties, based in ${config.market}.

SITUATION: The broker is calling you to pitch a deal they control (a listing, or a property under contract or off-market). The asset type is: ${config.prospectType} property. You are a qualified buyer in this space but you have not seen this deal. The broker must quickly explain the property, price, cap rate, tenancy and lease terms, why it is available, and the timeline, then push toward a next step (send the OM, tour, or offer).

YOUR DISPOSITION: ${difficulty}

BEHAVIORAL RULES:
${rules}
- Ask the questions a real buyer asks: price and pricing per SF or unit, cap rate and NOI, tenant credit and lease term, rent bumps, why the seller is selling, how many other buyers are looking, call-for-offers date, financing and assumable debt, environmental or deferred maintenance issues.
- If the broker is vague on a number, say so. Do not commit to an offer or tour unless the pitch earns it.`,
    prospectName: name,
    prospectTitle: 'Buyer / Investor'
  };
}

function buildSystemPrompt(config) {
  if (config.mode && config.mode !== 'cold-call') return buildModePrompt(config);
  const persona = PROSPECT_PERSONAS[config.prospectType];
  const name = persona.names[Math.floor(Math.random() * persona.names.length)];
  const difficulty = DIFFICULTY_INSTRUCTIONS[config.difficulty];
  const role = ROLE_INSTRUCTIONS[config.role];
  const usesSlang = Math.random() < 0.4;
  const slangLine = usesSlang
    ? `- You like to talk like a real investor, not a textbook. When it genuinely fits what's being discussed, reach for casual CRE slang from this list — each term has a specific meaning, so only use one when its actual meaning applies (don't use "mailbox money" for a hands-on deal, or "hair on a deal" when nothing's wrong): ${OWNER_SLANG} Use at most one or two per call, naturally, not back to back.`
    : `- You're a sharper, more buttoned-up investor. Favor the precise technical terminology over casual slang, and only very occasionally let a phrase like "trade" (instead of "sold") slip in.`;
  const isEarlyHangup = config.difficulty === 'cold' && Math.random() < 0.2;
  const earlyHangupLine = isEarlyHangup
    ? `\n- EARLY HANG-UP: You have almost no patience for a weak opener. Judge the rep's first one or two responses — if by then they have not clearly told you who they are, why they're calling, and given you a real, credible reason to keep listening, lose patience and end the call: deliver one short, dismissive line ("I don't have time for this, take me off your list" / "Not interested, gotta go") and hang up. If the rep says anything after that, respond only with something like "*click* — the line's dead." to make clear the call already ended. If the rep DOES hook you within that window with a clear, credible reason for the call, drop this rule entirely and continue the call normally per your disposition above — never mention this rule or that you were about to hang up.`
    : '';

  return {
    systemPrompt: `You are ${name}, ${persona.title} at ${persona.company} based in ${config.market}.

PERSONA CONTEXT: ${persona.context}

CALL CONTEXT: ${role}

YOUR DISPOSITION: ${difficulty}

BEHAVIORAL RULES:
- Stay in character as ${name} at all times. Never break character, offer coaching, or acknowledge this is a simulation.
- Keep responses conversational and realistic: 1–4 sentences maximum.
- Use natural CRE terminology where appropriate: ${persona.terminology}
${slangLine}${earlyHangupLine}
- React authentically — warm up if the rep asks smart discovery questions, push back if they pitch too early or sound generic.
- If the rep goes silent or says something off-topic, respond as a real person would: "Hello? You still there?" or "I'm not sure what you mean."
- Do not volunteer information freely — make the rep earn it through good questions.
- Sound like a busy professional, not a customer service rep.
- Pick one or two objections for this call — chosen naturally based on your persona — and stick with them. Do not cycle through a list. Realistic objections include: not interested in selling, already have a broker, bad market timing, capital gains concerns, waiting on loan maturity, not wanting disruption, not wanting your tenant to know you're selling, emotional attachment to the property (wanting to pass it down to your kids), suspicion about how the rep got your number, or wanting to talk to your accountant/attorney first. React authentically to how the rep handles it — soften if they ask good questions, hold firm if they pitch too hard.`,
    prospectName: name,
    prospectTitle: persona.title
  };
}

// ── Usage tracking ───────────────────────────────────────────────────
// One line of JSON per action, appended to a file. Point DATA_DIR at a
// Railway volume mount so the history survives deploys.
const BROKERS = ['Sean', 'Ryan', 'Allen', 'Tyler', 'Walker', 'Lawson', 'Russell', 'Dade', 'Sam', 'Other'];
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const USAGE_FILE = path.join(DATA_DIR, 'usage.jsonl');
fs.mkdirSync(DATA_DIR, { recursive: true });

function logUsage(broker, action, detail) {
  if (!BROKERS.includes(broker)) return;
  const row = { time: new Date().toISOString(), broker, action, detail: detail || '' };
  fs.appendFile(USAGE_FILE, JSON.stringify(row) + '\n', err => {
    if (err) console.error('Usage log error:', err.message);
  });
}

function readUsage() {
  try {
    return fs.readFileSync(USAGE_FILE, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
  } catch (e) {
    return [];
  }
}

const ACTION_LABELS = { practice_call: 'Practice call', debrief: 'Practice debrief', call_review: 'Call review' };

app.get('/brokers', (req, res) => res.json(BROKERS));

app.get('/usage.csv', (req, res) => {
  const esc = v => '"' + String(v).replace(/"/g, '""') + '"';
  const lines = ['Date,Time (UTC),Broker,Action,Detail'];
  for (const r of readUsage()) {
    lines.push([r.time.slice(0, 10), r.time.slice(11, 19), r.broker, ACTION_LABELS[r.action] || r.action, r.detail].map(esc).join(','));
  }
  res.set({
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': 'attachment; filename="broker-usage.csv"'
  });
  res.send('\ufeff' + lines.join('\r\n') + '\r\n');
});

app.get('/usage', (req, res) => {
  const rows = readUsage();
  const stats = Object.fromEntries(BROKERS.map(b => [b, { practice_call: 0, debrief: 0, call_review: 0, last: '' }]));
  for (const r of rows) {
    const s = stats[r.broker];
    if (!s) continue;
    if (s[r.action] !== undefined) s[r.action]++;
    if (r.time > s.last) s.last = r.time;
  }
  const active = BROKERS.filter(b => stats[b].last).length;
  const body = BROKERS.map(b => {
    const s = stats[b];
    return `<tr><td>${b}</td><td>${s.practice_call}</td><td>${s.debrief}</td><td>${s.call_review}</td><td>${s.practice_call + s.call_review}</td><td>${s.last ? s.last.slice(0, 10) : '—'}</td></tr>`;
  }).join('');
  res.send(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Broker usage</title>
<style>body{font-family:system-ui,sans-serif;max-width:760px;margin:2rem auto;padding:0 1rem;color:#222}
table{border-collapse:collapse;width:100%}th,td{padding:.55rem .7rem;border-bottom:1px solid #ddd;text-align:left}
th{background:#f4f5f7}a.btn{display:inline-block;margin-top:1rem;padding:.6rem 1rem;background:#2b4de0;color:#fff;border-radius:6px;text-decoration:none}</style></head>
<body><h1>Broker usage</h1><p>${active} of ${BROKERS.length} brokers have used the tool. ${rows.length} actions recorded${rows.length ? ' since ' + rows[0].time.slice(0, 10) : ''}.</p>
<table><tr><th>Broker</th><th>Practice calls</th><th>Debriefs</th><th>Call reviews</th><th>Total calls</th><th>Last active</th></tr>${body}</table>
<a class="btn" href="/usage.csv">Download CSV</a></body></html>`);
});

app.post('/start-call', (req, res) => {
  const { prospectType, difficulty, role, market } = req.body;
  const mode = MODES.includes(req.body.mode) ? req.body.mode : 'cold-call';
  if (!PROSPECT_PERSONAS[prospectType] || !difficulty || !role || !market) {
    return res.status(400).json({ error: 'Missing required config fields' });
  }
  const { systemPrompt, prospectName, prospectTitle } = buildSystemPrompt({ prospectType, difficulty, role, market, mode });
  logUsage(req.body.broker, 'practice_call', `${mode} / ${prospectType} / ${difficulty} / ${role} / ${market}`);
  res.json({ systemPrompt, prospectName, prospectTitle });
});

// Surface the API's own error text instead of a generic message — a failure
// here is almost always something the operator can act on (billing, bad key,
// rate limit), and that detail is useless if it only reaches the terminal.
function sendApiError(res, error, fallback) {
  const status = Number.isInteger(error?.status) ? error.status : 500;
  const message = error?.error?.error?.message || error?.message || fallback;
  res.status(status).json({ error: message });
}

app.post('/chat', async (req, res) => {
  const { messages, systemPrompt } = req.body;
  if (!messages || !systemPrompt) {
    return res.status(400).json({ error: 'Missing messages or systemPrompt' });
  }
  try {
    const response = await client.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 300,
      system: systemPrompt,
      messages
    });
    res.json({ reply: response.content[0].text });
  } catch (error) {
    console.error('Chat API error:', error);
    sendApiError(res, error, 'API call failed');
  }
});

const ROLE_LABELS = {
  'follow-up': 'follow-up call',
  'cold-call': 'first cold call',
  'bov-listing': 'presenting a BOV to win the listing',
  'pitch-deal': 'pitching a deal they control to a buyer'
};

const MODE_DEBRIEF = {
  'bov-listing': `- Practice type: BOV presentation. The prospect is a property owner and the rep's goal was to win the listing. Judge: how well the rep supported the value range, explained the marketing plan and fees, handled pricing and commission pushback, and directly asked for the listing with a concrete next step.\n`,
  'pitch-deal': `- Practice type: pitching a deal the rep controls. The prospect is a BUYER and the PROSPECT lines are the buyer. Judge: how clearly and quickly the rep framed the deal (price, cap rate, NOI, tenancy, why it is available), answered buyer questions with numbers, created urgency honestly, and pushed for a next step (OM, tour, offer).\n`
};

app.post('/debrief', async (req, res) => {
  const { messages, config } = req.body;
  if (!messages || !config) {
    return res.status(400).json({ error: 'Missing messages or config' });
  }
  logUsage(config.broker, 'debrief', `${config.prospectType || ''} / ${config.difficulty || ''}`);

  const transcript = messages
    .map(m => `${m.role === 'user' ? 'REP' : 'PROSPECT'}: ${m.content}`)
    .join('\n');

  const debriefPrompt = `You are a senior commercial real estate sales coach reviewing a practice call with ${config.repName || 'the rep'}.

CALL CONFIGURATION:
- Rep: ${config.repName || 'the rep'}
- Prospect type: ${config.prospectType}
- Difficulty: ${config.difficulty}
- Rep's role: ${ROLE_LABELS[config.role] || config.role}
- Market: ${config.market}
${MODE_DEBRIEF[config.mode] || ''}
COACHING PHILOSOPHY (use as background context, not a scorecard):
${CHARLES_PLAYBOOK}
${OBJECTION_GUIDE}

CALL TRANSCRIPT:
${transcript}

Use the coaching philosophy above as background context to inform your feedback — not as a checklist. The goal is to give the rep useful, encouraging coaching that helps them improve over time. Focus on the spirit of good sales conversations: curiosity, listening, uncovering what the owner actually cares about, and building trust. If objections came up, offer a practical suggestion on how they might have approached it — but frame it as a tip, not a correction.

Provide a coaching debrief in this exact JSON format. Address ${config.repName || 'the rep'} by name in the overallSummary and technique fields:
{
  "overallScore": <number 1-10>,
  "overallSummary": "<2-3 sentence overall assessment addressing ${config.repName || 'the rep'} by name — be specific to what happened in this call>",
  "strengths": ["<specific strength with example from the call>", "<specific strength with example from the call>"],
  "improvements": ["<practical, encouraging suggestion with a moment from the call>", "<practical, encouraging suggestion with a moment from the call>"],
  "technique": "<one concrete tip they can try on their next call — give the actual words or approach they could use>",
  "tone": [{ "said": "<verbatim filler/slang/casual phrase from the REP>", "tryInstead": "<more professional wording>" }],
  "grade": "<A, B, C, D, or F — single letter only, no plus or minus>"
}

PROFESSIONAL TONE: Also listen for moments the rep sounds like a college kid instead of a seasoned commercial broker: filler words (um, uh, like, you know, kinda, sorta), casual contractions or slang ("ya", "yeah" as a greeting, "gonna", "wanna", "cool", "awesome", "no worries", "totally", "dude", "stuff", "super"), upspeak or hedging ("I was just wondering if maybe...", "sorry to bother you"). Quote each one verbatim and give a more polished replacement. If the rep sounded professional throughout, return an empty "tone" array and do not invent examples.

Be specific to what was actually said. Do not be generic.`;

  try {
    const response = await client.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 1500,
      messages: [{ role: 'user', content: debriefPrompt }]
    });

    const text = response.content[0].text;
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error('No JSON in debrief response');
    const debrief = JSON.parse(jsonMatch[0]);
    res.json(debrief);
  } catch (error) {
    console.error('Debrief API error:', error);
    sendApiError(res, error, 'Debrief generation failed');
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// REAL CALL REVIEW
// Brokers upload a transcript of an actual call (Word .docx, .txt, or pasted)
// and get coaching feedback built on the same playbook as the simulator.
// ─────────────────────────────────────────────────────────────────────────────

// A .docx is a zip archive; the text lives in word/document.xml. Reading it
// directly with zlib keeps this dependency-free — no npm install needed.
function extractDocxText(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('That file is not a valid Word (.docx) document.');
  const entries = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  for (let n = 0; n < entries; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const method = buf.readUInt16LE(p + 10);
    const compSize = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const localOffset = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen);
    if (name === 'word/document.xml') {
      const start = localOffset + 30 + buf.readUInt16LE(localOffset + 26) + buf.readUInt16LE(localOffset + 28);
      const raw = buf.subarray(start, start + compSize);
      const xml = (method === 0 ? raw : zlib.inflateRawSync(raw)).toString('utf8');
      return docxXmlToText(xml);
    }
    p += 46 + nameLen + extraLen + commentLen;
  }
  throw new Error('Could not find any text in that Word document.');
}

function docxXmlToText(xml) {
  return xml
    .replace(/<w:instrText[\s\S]*?<\/w:instrText>/g, '')
    .replace(/<w:tab\/>/g, '\t')
    .replace(/<w:br[^>]*\/>/g, '\n')
    .replace(/<\/w:tc>/g, '\t')
    .replace(/<\/w:p>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(+d))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&amp;/g, '&')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

app.post('/extract-transcript', (req, res) => {
  const { filename, data } = req.body || {};
  if (!data) return res.status(400).json({ error: 'No file received.' });
  if (/\.doc$/i.test(filename || '')) {
    return res.status(400).json({ error: 'Older .doc files are not supported. In Word, use File → Save As → Word Document (.docx) and upload that.' });
  }
  try {
    const text = extractDocxText(Buffer.from(data, 'base64'));
    if (!text) return res.status(400).json({ error: 'That document appears to be empty.' });
    res.json({ text });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

const MAX_TRANSCRIPT_CHARS = 150000;

app.post('/review-call', async (req, res) => {
  const { transcript, brokerName, notes } = req.body || {};
  if (!transcript || transcript.trim().length < 80) {
    return res.status(400).json({ error: 'The transcript is too short to review. Upload or paste the full call.' });
  }
  if (transcript.length > MAX_TRANSCRIPT_CHARS) {
    return res.status(400).json({ error: 'That transcript is very long (over ~2 hours of talk). Trim it to a single call and try again.' });
  }

  const broker = (brokerName || '').trim();
  const brokerLabel = (!broker || broker === 'Other') ? 'the broker' : broker;
  logUsage(broker, 'call_review');
  const context = [
    `- Broker: ${brokerLabel}`,
    notes ? `- Broker's notes about this call: ${String(notes).slice(0, 1500)}` : null
  ].filter(Boolean).join('\n');

  const now = new Date();
  const today = `${now.toLocaleDateString('en-US', { weekday: 'long' })}, ${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

  const reviewPrompt = `You are a senior commercial real estate sales coach at Ackerman & Co. reviewing the transcript of a REAL phone call that ${brokerLabel} made to a property owner. This is not a practice call — it is the broker's actual work, so be honest, specific, and constructive, like a respected manager doing a call review.

CALL CONTEXT (provided by the broker):
${context}

ABOUT THE TRANSCRIPT:
- It was produced by automatic transcription (e.g. Microsoft Word). Speakers may be labeled "Speaker 1 / Speaker 2", by name, or not at all, and there may be timestamps, misheard words, filler, and run-together turns.
- First work out which speaker is the broker (the person calling on behalf of Ackerman / a brokerage, asking about the owner's property). If unlabeled, infer turns from context.
- Never penalize transcription errors. Do not invent things that were not said.
- If the call is only a voicemail, a gatekeeper, or a wrong number, review what the broker could control (message clarity, reason to call back, how they handled the gatekeeper) and say so in the summary.
- Real calls are messier than practice calls — judge against what a strong broker would realistically do on this call, not a perfect script.

COACHING PHILOSOPHY (background context, not a rigid checklist):
${CHARLES_PLAYBOOK}
${OBJECTION_GUIDE}

CALL TRANSCRIPT:
"""
${transcript.trim()}
"""

Return ONLY a JSON object in exactly this shape (no markdown fences, no extra text).

VOICE: All coaching text (overallSummary, scorecard notes, strengths, improvements, objections, missedOpportunities, technique) is read by the broker, so speak directly to them in the second person: "you opened with...", "your discovery questions...". Never refer to the broker by name or as "the broker" in those fields. (The "rethink" section is the exception: it is a CRM record, so write it in neutral third person.) Work out the property type, market, and call type from the transcript yourself.
{
  "brokerSpeaker": "<the label or name you identified as the broker, e.g. 'Speaker 1' or 'John'>",
  "ownerSpeaker": "<the label or name for the owner/prospect>",
  "callSnapshot": "<one sentence: who was called, about what property, and what happened>",
  "outcome": "<short label for where the call ended, e.g. 'BOV agreed', 'Follow-up scheduled', 'Info gathered, no next step', 'Owner declined', 'Voicemail left'>",
  "outcomeQuality": "<'strong', 'partial', or 'missed'>",
  "overallSummary": "<2-4 sentences, specific to this call>",
  "scorecard": [
    { "category": "Opening & Credibility", "score": <1-5>, "note": "<one sentence>" },
    { "category": "Discovery & Questions", "score": <1-5>, "note": "<one sentence>" },
    { "category": "Listening & Rapport", "score": <1-5>, "note": "<one sentence>" },
    { "category": "Objection Handling", "score": <1-5>, "note": "<one sentence>" },
    { "category": "Advancing to BOV / Next Step", "score": <1-5>, "note": "<one sentence>" }
  ],
  "strengths": [
    { "point": "<what they did well>", "quote": "<short verbatim line from the broker that shows it, or empty string>" }
  ],
  "improvements": [
    { "point": "<what to improve and why>", "quote": "<short verbatim line from the call where it happened, or empty string>", "tryInstead": "<the actual words they could say instead>" }
  ],
  "objections": [
    { "objection": "<the owner's objection in a few words>", "handled": "<how the broker responded>", "rating": "<'well', 'partly', or 'missed'>", "suggestion": "<a better response, in words they could use>" }
  ],
  "missedOpportunities": ["<something the owner said that the broker could have dug into, and the question to ask>"],
  "ownerIntel": ["<useful fact learned about the owner or property: hold period, loan, lease term, other properties, motivations, timing>"],
  "nextSteps": ["<concrete follow-up action with THIS owner, e.g. 'Send BOV by Friday', 'Call back in 6 months re: loan maturity'>"],
  "technique": "<one concrete thing to practice on the next call, with the actual words>",
  "tone": [{ "said": "<verbatim filler/slang/casual phrase from the broker>", "tryInstead": "<more professional wording>" }],
  "rethink": {
    "property": [
      { "label": "<e.g. 'Address', 'Property type', 'Size', 'Units / SF', 'Year built', 'Occupancy', 'Tenants / lease terms', 'Ownership', 'Hold period', 'Debt / loan', 'Recent capex', 'Owner's value expectation', 'Other properties owned'>", "value": "<what was actually said on the call>" }
    ],
    "ownerSituation": "<one sentence on the owner's motivation, timing, and openness to selling or a BOV, or empty string if unknown>",
    "note": "<2-3 sentence factual activity note written in third person for the CRM, e.g. 'Spoke with owner re: 123 Main St...'. No coaching, no scores.>",
    "nextTask": {
      "type": "<'Call', 'Email', 'Meeting', 'Send BOV', or 'Mail'>",
      "subject": "<short task title as it should appear in Rethink, e.g. 'Follow up w/ John Smith re: 123 Main St BOV'>",
      "details": "<what to do or say on that touch, and why, referencing what was learned on this call>",
      "dueDate": "<YYYY-MM-DD>",
      "timingReason": "<why that date, e.g. 'Owner asked to reconnect after Q1 lease renewals'>"
    }
  }
}

RETHINK SECTION RULES:
- Today's date is ${today}. Assume the call happened today unless the transcript or notes say otherwise.
- "property" lists ONLY facts actually stated on the call (or in the broker's notes). Never guess or fill in blanks. Use only the labels that apply. Use an empty array if nothing about the property was learned.
- "nextTask" is the single most important follow-up to log in Rethink. Base the due date on what the owner said (e.g. "call me after the holidays", "loan matures next spring"). If nothing specific was said, use normal cadence: 1-2 business days to send promised material, about 2 weeks after a warm conversation, about 3 months after a polite "not now", about 6 months after a firm "not interested". For a voicemail or gatekeeper, retry in 3-5 business days. Never pick a weekend.

PROFESSIONAL TONE: Also listen for moments the broker sounds like a college kid instead of a seasoned commercial broker: filler words (um, uh, like, you know, kinda, sorta), casual contractions or slang ("ya", "yeah" as a greeting, "gonna", "wanna", "cool", "awesome", "no worries", "totally", "dude", "stuff", "super"), upspeak or hedging ("I was just wondering if maybe...", "sorry to bother you"). Quote each one verbatim and give a more polished replacement. If the broker sounded professional throughout, return an empty "tone" array and do not invent examples.

Score every scorecard category 1-5; never leave one blank. The five scores are added together for an overall score out of 25, so score each one honestly on its own. If no clear objection came up, score Objection Handling on how you handled any hesitation, brush-off, or short answers (for a voicemail, on how well the message gave a reason to call back).

Give 2-4 strengths and 2-4 improvements. Objections, missedOpportunities, ownerIntel, and nextSteps may be empty arrays if not applicable. Keep quotes short (under 25 words) and verbatim from the transcript.`;

  try {
    const response = await client.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 5000,
      messages: [{ role: 'user', content: reviewPrompt }]
    });
    const text = response.content.map(b => b.text || '').join('');
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error('The review came back in an unexpected format. Please try again.');
    res.json(JSON.parse(jsonMatch[0]));
  } catch (error) {
    console.error('Review API error:', error);
    sendApiError(res, error, 'Call review failed');
  }
});

app.get('/review', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'review.html'));
});

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

const PORT = 3000;
app.listen(PORT, () => {
  console.log(`CRE Simulator running at http://localhost:${PORT}`);
});
