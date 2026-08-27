const Anthropic = require("@anthropic-ai/sdk");

const BOT_TOKEN = process.env.BOT_TOKEN;
const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY;
const PAYPAL_CLIENT_ID = process.env.PAYPAL_CLIENT_ID;
const PAYPAL_SECRET = process.env.PAYPAL_SECRET;
const PAYPAL_PLAN_ID = process.env.PAYPAL_PLAN_ID;

const anthropic = new Anthropic({ apiKey: ANTHROPIC_API_KEY });

const users = {};

function getUser(id) {
  if (!users[id]) {
    users[id] = {
      id, isPro: false, proExpiry: null,
      streak: 0, lastSession: null, sessions: 0,
      lang: null, joinedAt: new Date().toISOString(),
    };
  }
  return users[id];
}

function isProActive(user) {
  if (!user.isPro || !user.proExpiry) return false;
  return new Date(user.proExpiry) > new Date();
}

function updateStreak(user) {
  const now = new Date();
  const last = user.lastSession ? new Date(user.lastSession) : null;
  if (!last) { user.streak = 1; }
  else {
    const diff = Math.floor((now - last) / (1000 * 60 * 60 * 24));
    if (diff === 1) user.streak += 1;
    else if (diff > 1) user.streak = 1;
  }
  user.lastSession = new Date().toISOString();
  user.sessions += 1;
}

// ---------------------------------------------------------------------------
// PayPal
// ---------------------------------------------------------------------------
async function getPayPalToken() {
  const res = await fetch("https://api-m.paypal.com/v1/oauth2/token", {
    method: "POST",
    headers: {
      "Authorization": `Basic ${Buffer.from(`${PAYPAL_CLIENT_ID}:${PAYPAL_SECRET}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
  });
  const data = await res.json();
  return data.access_token;
}

async function createPayPalSubscriptionLink(userId, lang) {
  try {
    const token = await getPayPalToken();
    const res = await fetch("https://api-m.paypal.com/v1/billing/subscriptions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${token}`,
        "Content-Type": "application/json",
        "PayPal-Request-Id": `asanai-pilates-${userId}-${Date.now()}`,
      },
      body: JSON.stringify({
        plan_id: PAYPAL_PLAN_ID,
        application_context: {
          brand_name: "Asanai Pilates",
          locale: lang === "es" ? "es-CR" : lang === "pt" ? "pt-BR" : "en-US",
          shipping_preference: "NO_SHIPPING",
          user_action: "SUBSCRIBE_NOW",
          return_url: `https://asanai-pilates-bot.vercel.app/api/webhook?action=paypal_success&user=${userId}`,
          cancel_url: `https://asanai-pilates-bot.vercel.app/api/webhook?action=paypal_cancel&user=${userId}`,
        },
      }),
    });
    const data = await res.json();
    const approvalLink = data.links?.find(l => l.rel === "approve");
    return approvalLink?.href || null;
  } catch (err) {
    console.error("PayPal error:", err);
    return null;
  }
}

// ---------------------------------------------------------------------------
// Translations
// ---------------------------------------------------------------------------
const T = {
  en: {
    welcome: (n) => `🏃 <b>Welcome to Asanai Pilates, ${n}!</b>\n\nYour AI-powered Pilates coach — right here in Telegram.\n\n✨ Personalized AI Pilates routines\n📚 Guided classes anytime\n🔥 Daily streak tracking\n⭐ Pro: unlimited access for $7.99/month\n\nWhat would you like to work on today?`,
    chooseGoal: "🏃 <b>What would you like to focus on?</b>\n\nChoose your goal and I'll generate a personalized Pilates routine:",
    generating: "✨ <i>Generating your personalized Pilates routine...</i>",
    error: "Something went wrong. Please try again.",
    classesTextFree: "📚 <b>Classes</b>\n\nFree classes are open. Upgrade to Pro to unlock everything.",
    classesTextPro: "📚 <b>All Classes</b>\n\nAll sessions unlocked. Enjoy your workout!",
    classLocked: "🔒 <b>Pro Class</b>\n\nUpgrade to Pro to unlock all classes, unlimited AI routines and full programs.",
    sessionDone: (s, sess) => `🎉 <b>Session complete!</b>\n\nExcellent work!\n\n🔥 Streak: <b>${s} days</b>\n📊 Sessions: <b>${sess}</b>`,
    streakMsg: (user, pro) => {
      const s = user.streak;
      const msg = s >= 7 ? `🏆 <b>${s}-day streak!</b> You're crushing it!` : s >= 3 ? `🔥 <b>${s}-day streak!</b> Keep going!` : s === 1 ? `🌱 <b>1-day streak.</b> Come back tomorrow!` : `💪 Complete a session to start your streak!`;
      return `📊 <b>Your Progress</b>\n\n${msg}\n\n📅 Sessions: <b>${user.sessions}</b>\n⭐ Plan: <b>${pro ? "Pro ✅" : "Free"}</b>`;
    },
    upgradeText: "⭐ <b>Asanai Pilates Pro — $7.99/month</b>\n\nUnlock everything:\n\n✅ Unlimited daily AI Pilates routines\n✅ All classes + new ones weekly\n✅ Full 30-day programs\n✅ Progress reports\n✅ Priority AI coaching\n\nCancel anytime. Less than a coffee per week. ☕",
    proActive: (d) => `⭐ <b>Pro Active</b>\n\nMembership active until <b>${d}</b>.\n\nEnjoy unlimited access! 🏃\n\n─────────────────\n❌ <b>Want to cancel?</b>\nManage your subscription anytime on PayPal:\npaypal.com/myaccount/autopay`,
    paymentLink: "👇 Tap below to complete your subscription securely via PayPal:",
    paymentSuccess: "🎉 <b>Welcome to Asanai Pilates Pro!</b>\n\nYour monthly membership is now active.\n\n✅ All classes unlocked\n✅ Unlimited AI routines\n✅ Full programs available\n\nLet's get moving! 🏃",
    paymentError: "⚠️ Could not generate payment link. Please try again in a moment.",
    goals: { core: "💪 Core strength", posture: "🧍 Posture fix", flexibility: "🤸 Flexibility", beginner: "🌱 Beginner flow", toning: "✨ Body toning", back: "🦴 Back relief" },
    btn: {
      plan: "🏃 Get my Pilates routine", classes: "📚 Classes", streak: "🔥 My streak",
      goPro: "⭐ Go Pro — $7.99/mo", proActive: "⭐ Pro active ✅",
      lang: "🌐 Language", upgrade: "⭐ Subscribe via PayPal",
      back: "← Back", home: "← Home", allClasses: "← All classes",
      done: "✅ Mark as done", newSession: "🏃 Start a session",
      diffGoal: "🔄 Different focus", changeLang: "Choose your language:",
    },
    streakLabel: (s, sess) => `\n\n🔥 Streak: <b>${s} days</b> · Sessions: <b>${sess}</b>`,
  },
  es: {
    welcome: (n) => `🏃 <b>¡Bienvenido a Asanai Pilates, ${n}!</b>\n\nTu coach de Pilates con IA — aquí en Telegram.\n\n✨ Rutinas de Pilates personalizadas con IA\n📚 Clases guiadas cuando quieras\n🔥 Racha diaria\n⭐ Pro: acceso ilimitado por $7.99/mes\n\n¿En qué te gustaría trabajar hoy?`,
    chooseGoal: "🏃 <b>¿En qué quieres enfocarte?</b>\n\nElige tu objetivo y generaré una rutina de Pilates personalizada:",
    generating: "✨ <i>Generando tu rutina de Pilates personalizada...</i>",
    error: "Algo salió mal. Por favor intenta de nuevo.",
    classesTextFree: "📚 <b>Clases</b>\n\nClases gratuitas disponibles. Mejora a Pro para desbloquear todo.",
    classesTextPro: "📚 <b>Todas las Clases</b>\n\n¡Todas las sesiones desbloqueadas. Disfruta tu entrenamiento!",
    classLocked: "🔒 <b>Clase Pro</b>\n\nMejora a Pro para desbloquear todas las clases, rutinas ilimitadas y programas completos.",
    sessionDone: (s, sess) => `🎉 <b>¡Sesión completada!</b>\n\n¡Excelente trabajo!\n\n🔥 Racha: <b>${s} días</b>\n📊 Sesiones: <b>${sess}</b>`,
    streakMsg: (user, pro) => {
      const s = user.streak;
      const msg = s >= 7 ? `🏆 <b>¡Racha de ${s} días!</b> ¡Lo estás logrando!` : s >= 3 ? `🔥 <b>¡Racha de ${s} días!</b> ¡Sigue así!` : s === 1 ? `🌱 <b>Racha de 1 día.</b> ¡Vuelve mañana!` : `💪 ¡Completa una sesión para comenzar tu racha!`;
      return `📊 <b>Tu Progreso</b>\n\n${msg}\n\n📅 Sesiones: <b>${user.sessions}</b>\n⭐ Plan: <b>${pro ? "Pro ✅" : "Gratis"}</b>`;
    },
    upgradeText: "⭐ <b>Asanai Pilates Pro — $7.99/mes</b>\n\nDesbloquea todo:\n\n✅ Rutinas de Pilates ilimitadas con IA\n✅ Todas las clases + nuevas cada semana\n✅ Programas completos de 30 días\n✅ Reportes de progreso\n✅ Coaching IA prioritario\n\nCancela cuando quieras. Menos que un café por semana. ☕",
    proActive: (d) => `⭐ <b>Pro Activo</b>\n\nMembresía activa hasta <b>${d}</b>.\n\n¡Disfruta acceso ilimitado! 🏃\n\n─────────────────\n❌ <b>¿Quieres cancelar?</b>\nAdministra tu suscripción cuando quieras en PayPal:\npaypal.com/myaccount/autopay`,
    paymentLink: "👇 Toca abajo para completar tu suscripción de forma segura vía PayPal:",
    paymentSuccess: "🎉 <b>¡Bienvenido a Asanai Pilates Pro!</b>\n\nTu membresía mensual está activa.\n\n✅ Todas las clases desbloqueadas\n✅ Rutinas IA ilimitadas\n✅ Programas completos disponibles\n\n¡A moverse! 🏃",
    paymentError: "⚠️ No se pudo generar el enlace de pago. Intenta de nuevo en un momento.",
    goals: { core: "💪 Fuerza de núcleo", posture: "🧍 Corregir postura", flexibility: "🤸 Flexibilidad", beginner: "🌱 Flujo para principiantes", toning: "✨ Tonificar el cuerpo", back: "🦴 Alivio de espalda" },
    btn: {
      plan: "🏃 Mi rutina de Pilates", classes: "📚 Clases", streak: "🔥 Mi racha",
      goPro: "⭐ Ir a Pro — $7.99/mes", proActive: "⭐ Pro activo ✅",
      lang: "🌐 Idioma", upgrade: "⭐ Suscribirse vía PayPal",
      back: "← Atrás", home: "← Inicio", allClasses: "← Todas las clases",
      done: "✅ Marcar como hecho", newSession: "🏃 Iniciar sesión",
      diffGoal: "🔄 Otro enfoque", changeLang: "Elige tu idioma:",
    },
    streakLabel: (s, sess) => `\n\n🔥 Racha: <b>${s} días</b> · Sesiones: <b>${sess}</b>`,
  },
  pt: {
    welcome: (n) => `🏃 <b>Bem-vindo ao Asanai Pilates, ${n}!</b>\n\nSeu coach de Pilates com IA — aqui no Telegram.\n\n✨ Rotinas de Pilates personalizadas com IA\n📚 Aulas guiadas a qualquer hora\n🔥 Sequência diária\n⭐ Pro: acesso ilimitado por $7.99/mês\n\nNo que você gostaria de trabalhar hoje?`,
    chooseGoal: "🏃 <b>No que você quer se concentrar?</b>\n\nEscolha seu objetivo e vou gerar uma rotina de Pilates personalizada:",
    generating: "✨ <i>Gerando sua rotina de Pilates personalizada...</i>",
    error: "Algo deu errado. Por favor tente novamente.",
    classesTextFree: "📚 <b>Aulas</b>\n\nAulas gratuitas disponíveis. Atualize para Pro para desbloquear tudo.",
    classesTextPro: "📚 <b>Todas as Aulas</b>\n\nTodas as sessões desbloqueadas. Aproveite seu treino!",
    classLocked: "🔒 <b>Aula Pro</b>\n\nAtualize para Pro para desbloquear todas as aulas, rotinas ilimitadas e programas completos.",
    sessionDone: (s, sess) => `🎉 <b>Sessão completa!</b>\n\nExcelente trabalho!\n\n🔥 Sequência: <b>${s} dias</b>\n📊 Sessões: <b>${sess}</b>`,
    streakMsg: (user, pro) => {
      const s = user.streak;
      const msg = s >= 7 ? `🏆 <b>Sequência de ${s} dias!</b> Você está arrasando!` : s >= 3 ? `🔥 <b>Sequência de ${s} dias!</b> Continue assim!` : s === 1 ? `🌱 <b>Sequência de 1 dia.</b> Volte amanhã!` : `💪 Complete uma sessão para começar sua sequência!`;
      return `📊 <b>Seu Progresso</b>\n\n${msg}\n\n📅 Sessões: <b>${user.sessions}</b>\n⭐ Plano: <b>${pro ? "Pro ✅" : "Grátis"}</b>`;
    },
    upgradeText: "⭐ <b>Asanai Pilates Pro — $7.99/mês</b>\n\nDesbloqueie tudo:\n\n✅ Rotinas de Pilates ilimitadas com IA\n✅ Todas as aulas + novas toda semana\n✅ Programas completos de 30 dias\n✅ Relatórios de progresso\n✅ Coaching IA prioritário\n\nCancele quando quiser. Menos que um café por semana. ☕",
    proActive: (d) => `⭐ <b>Pro Ativo</b>\n\nAssinatura ativa até <b>${d}</b>.\n\nAproveite o acesso ilimitado! 🏃\n\n─────────────────\n❌ <b>Quer cancelar?</b>\nGerencie sua assinatura a qualquer momento no PayPal:\npaypal.com/myaccount/autopay`,
    paymentLink: "👇 Toque abaixo para completar sua assinatura com segurança via PayPal:",
    paymentSuccess: "🎉 <b>Bem-vindo ao Asanai Pilates Pro!</b>\n\nSua assinatura mensal está ativa.\n\n✅ Todas as aulas desbloqueadas\n✅ Rotinas IA ilimitadas\n✅ Programas completos disponíveis\n\nVamos nos mover! 🏃",
    paymentError: "⚠️ Não foi possível gerar o link de pagamento. Tente novamente em instantes.",
    goals: { core: "💪 Força do core", posture: "🧍 Corrigir postura", flexibility: "🤸 Flexibilidade", beginner: "🌱 Fluxo iniciante", toning: "✨ Tonificar o corpo", back: "🦴 Alívio das costas" },
    btn: {
      plan: "🏃 Minha rotina de Pilates", classes: "📚 Aulas", streak: "🔥 Minha sequência",
      goPro: "⭐ Ir para Pro — $7.99/mês", proActive: "⭐ Pro ativo ✅",
      lang: "🌐 Idioma", upgrade: "⭐ Assinar via PayPal",
      back: "← Voltar", home: "← Início", allClasses: "← Todas as aulas",
      done: "✅ Marcar como concluído", newSession: "🏃 Iniciar sessão",
      diffGoal: "🔄 Outro foco", changeLang: "Escolha seu idioma:",
    },
    streakLabel: (s, sess) => `\n\n🔥 Sequência: <b>${s} dias</b> · Sessões: <b>${sess}</b>`,
  },
};

function tx(user) { return T[user.lang || "en"]; }

// ---------------------------------------------------------------------------
// Telegram helpers
// ---------------------------------------------------------------------------
async function callTelegram(method, body) {
  const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/${method}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  return res.json();
}

async function sendMessage(chatId, text, extra = {}) {
  return callTelegram("sendMessage", { chat_id: chatId, text, parse_mode: "HTML", ...extra });
}

async function editMessage(chatId, msgId, text, extra = {}) {
  return callTelegram("editMessageText", { chat_id: chatId, message_id: msgId, text, parse_mode: "HTML", ...extra });
}

// ---------------------------------------------------------------------------
// Keyboards
// ---------------------------------------------------------------------------
function mainMenu(user) {
  const t = tx(user);
  const pro = isProActive(user);
  return {
    inline_keyboard: [
      [{ text: t.btn.plan, callback_data: "menu_plan" }, { text: t.btn.classes, callback_data: "menu_classes" }],
      [{ text: t.btn.streak, callback_data: "menu_streak" }, { text: pro ? t.btn.proActive : t.btn.goPro, callback_data: pro ? "menu_profile" : "menu_upgrade" }],
      [{ text: t.btn.lang, callback_data: "menu_lang" }],
    ],
  };
}

function goalMenu(user) {
  const t = tx(user);
  return {
    inline_keyboard: [
      [{ text: t.goals.core, callback_data: "plan_core" }, { text: t.goals.posture, callback_data: "plan_posture" }],
      [{ text: t.goals.flexibility, callback_data: "plan_flexibility" }, { text: t.goals.beginner, callback_data: "plan_beginner" }],
      [{ text: t.goals.toning, callback_data: "plan_toning" }, { text: t.goals.back, callback_data: "plan_back" }],
      [{ text: t.btn.back, callback_data: "back_main" }],
    ],
  };
}

function classesMenu(user) {
  const pro = isProActive(user);
  const t = tx(user);
  const lock = pro ? "" : " 🔒";
  return {
    inline_keyboard: [
      [{ text: "🌱 Beginner Mat — 20 min", callback_data: "class_beginner" }],
      [{ text: "💪 Core Essentials — 25 min", callback_data: "class_core" }],
      [{ text: "🧍 Posture Reset — 20 min", callback_data: "class_posture" }],
      [{ text: `🔥 Power Pilates — 45 min${lock}`, callback_data: pro ? "class_power" : "class_locked" }],
      [{ text: `✨ Full Body Sculpt — 40 min${lock}`, callback_data: pro ? "class_sculpt" : "class_locked" }],
      [{ text: `🦴 Back & Spine Restore — 35 min${lock}`, callback_data: pro ? "class_back" : "class_locked" }],
      [{ text: t.btn.back, callback_data: "back_main" }],
    ],
  };
}

function langMenu() {
  return {
    inline_keyboard: [
      [{ text: "🇺🇸 English", callback_data: "lang_en" }],
      [{ text: "🇪🇸 Español", callback_data: "lang_es" }],
      [{ text: "🇧🇷 Português", callback_data: "lang_pt" }],
    ],
  };
}

// ---------------------------------------------------------------------------
// Class content
// ---------------------------------------------------------------------------
function getClassInfo(key, lang) {
  const data = {
    en: {
      class_beginner: { title: "🌱 Beginner Mat Pilates", body: `<b>20 min · Beginner · Free</b>\n\nThe perfect introduction to Pilates. Learn the foundational movements and breathing techniques.\n\n<b>Sequence:</b>\nBreathing & imprint → Hundred prep → Single leg stretch → Spine stretch → Rolling like a ball\n\n💡 <i>Focus on your breath and finding your powerhouse.</i>` },
      class_core: { title: "💪 Core Essentials", body: `<b>25 min · Beginner · Free</b>\n\nBuild deep core strength with classic Pilates exercises targeting your powerhouse.\n\n<b>Sequence:</b>\nImprint & release → The hundred → Roll up → Single leg circles → Criss cross\n\n💡 <i>Every movement starts from your core. Draw your navel to your spine.</i>` },
      class_posture: { title: "🧍 Posture Reset", body: `<b>20 min · All levels · Free</b>\n\nRelease tension from sitting and reset your posture with targeted Pilates movements.\n\n<b>Sequence:</b>\nSpine stretch forward → Swan prep → Chest lift → Shoulder bridge → Mermaid stretch\n\n💡 <i>Imagine a string pulling the crown of your head to the ceiling.</i>` },
      class_power: { title: "🔥 Power Pilates", body: `<b>45 min · Intermediate · Pro</b>\n\nA challenging full-body Pilates workout that builds strength, endurance and control.\n\n<b>Sequence:</b>\nWarm-up → The hundred → Roll over → Teaser → Side kick series → Push-up series\n\n💡 <i>Precision over speed. Every rep counts.</i>` },
      class_sculpt: { title: "✨ Full Body Sculpt", body: `<b>40 min · Intermediate · Pro</b>\n\nSculpt and tone every muscle group with this comprehensive Pilates circuit.\n\n<b>Sequence:</b>\nStanding warm-up → Mat series → Side lying series → Glute work → Standing cool-down\n\n💡 <i>Long, lean movements. Think elongation not bulk.</i>` },
      class_back: { title: "🦴 Back & Spine Restore", body: `<b>35 min · All levels · Pro</b>\n\nSpecifically designed to relieve back pain and restore spinal health through gentle Pilates.\n\n<b>Sequence:</b>\nPelvic tilts → Knee folds → Spine twist → Cat stretch → Child's rest → Shell stretch\n\n💡 <i>Move gently and stop if anything hurts. Listen to your body.</i>` },
    },
    es: {
      class_beginner: { title: "🌱 Pilates en Colchoneta para Principiantes", body: `<b>20 min · Principiante · Gratis</b>\n\nLa introducción perfecta al Pilates. Aprende los movimientos fundamentales y técnicas de respiración.\n\n<b>Secuencia:</b>\nRespiración e impronta → Preparación para los cien → Estiramiento de pierna simple → Estiramiento de columna → Rodar como una pelota\n\n💡 <i>Enfócate en tu respiración y encontrar tu centro de poder.</i>` },
      class_core: { title: "💪 Esenciales del Core", body: `<b>25 min · Principiante · Gratis</b>\n\nConstruye fuerza profunda del núcleo con ejercicios clásicos de Pilates.\n\n<b>Secuencia:</b>\nImpronta y liberación → Los cien → Enrollar → Círculos de pierna → Criss cross\n\n💡 <i>Todo movimiento comienza desde tu núcleo. Lleva el ombligo hacia la columna.</i>` },
      class_posture: { title: "🧍 Reseteo de Postura", body: `<b>20 min · Todos los niveles · Gratis</b>\n\nLibera tensión de estar sentado y resetea tu postura con movimientos de Pilates.\n\n<b>Secuencia:</b>\nEstiramiento de columna → Preparación del cisne → Elevación del pecho → Puente de hombros → Estiramiento sirena\n\n💡 <i>Imagina un hilo jalando la coronilla hacia el techo.</i>` },
      class_power: { title: "🔥 Pilates de Poder", body: `<b>45 min · Intermedio · Pro</b>\n\nUn desafiante entrenamiento de Pilates de cuerpo completo.\n\n<b>Secuencia:</b>\nCalentamiento → Los cien → Roll over → Teaser → Serie de patadas laterales → Serie de lagartijas\n\n💡 <i>Precisión sobre velocidad. Cada repetición cuenta.</i>` },
      class_sculpt: { title: "✨ Esculpido de Cuerpo Completo", body: `<b>40 min · Intermedio · Pro</b>\n\nEsculpe y tonifica cada grupo muscular con este circuito completo de Pilates.\n\n<b>Secuencia:</b>\nCalentamiento de pie → Serie en colchoneta → Serie lateral → Trabajo de glúteos → Enfriamiento\n\n💡 <i>Movimientos largos y alargados. Piensa en elongación, no en volumen.</i>` },
      class_back: { title: "🦴 Restauración de Espalda y Columna", body: `<b>35 min · Todos · Pro</b>\n\nDiseñado específicamente para aliviar el dolor de espalda y restaurar la salud de la columna.\n\n<b>Secuencia:</b>\nInclinaciones pélvicas → Dobleces de rodilla → Torsión de columna → Estiramiento de gato → Descanso → Estiramiento de concha\n\n💡 <i>Muévete suavemente y detente si algo duele. Escucha tu cuerpo.</i>` },
    },
    pt: {
      class_beginner: { title: "🌱 Pilates no Solo para Iniciantes", body: `<b>20 min · Iniciante · Grátis</b>\n\nA introdução perfeita ao Pilates. Aprenda os movimentos fundamentais e técnicas de respiração.\n\n<b>Sequência:</b>\nRespiração e imprint → Preparação para o cem → Alongamento de perna simples → Alongamento da coluna → Rolar como uma bola\n\n💡 <i>Foque na sua respiração e encontre seu powerhouse.</i>` },
      class_core: { title: "💪 Essenciais do Core", body: `<b>25 min · Iniciante · Grátis</b>\n\nConstrua força profunda do core com exercícios clássicos de Pilates.\n\n<b>Sequência:</b>\nImprint e liberação → O cem → Roll up → Círculos de perna → Criss cross\n\n💡 <i>Todo movimento começa do seu core. Leve o umbigo em direção à coluna.</i>` },
      class_posture: { title: "🧍 Reset de Postura", body: `<b>20 min · Todos os níveis · Grátis</b>\n\nLibere a tensão de ficar sentado e redefina sua postura com movimentos de Pilates.\n\n<b>Sequência:</b>\nAlong. da coluna → Preparação do cisne → Elevação do peito → Ponte de ombros → Alongamento sereia\n\n💡 <i>Imagine um fio puxando o topo da cabeça para o teto.</i>` },
      class_power: { title: "🔥 Power Pilates", body: `<b>45 min · Intermediário · Pro</b>\n\nUm desafiador treino de Pilates corpo inteiro.\n\n<b>Sequência:</b>\nAquecimento → O cem → Roll over → Teaser → Série de chute lateral → Série de flexão\n\n💡 <i>Precisão sobre velocidade. Cada repetição conta.</i>` },
      class_sculpt: { title: "✨ Esculpir o Corpo Todo", body: `<b>40 min · Intermediário · Pro</b>\n\nEsculpa e tonifique cada grupo muscular com este circuito completo de Pilates.\n\n<b>Sequência:</b>\nAquecimento em pé → Série no solo → Série lateral → Trabalho de glúteos → Resfriamento\n\n💡 <i>Movimentos longos e alongados. Pense em elongação, não em volume.</i>` },
      class_back: { title: "🦴 Restauração das Costas e Coluna", body: `<b>35 min · Todos · Pro</b>\n\nEspecificamente projetado para aliviar dores nas costas e restaurar a saúde da coluna.\n\n<b>Sequência:</b>\nInclinações pélvicas → Dobras de joelho → Torção da coluna → Alongamento do gato → Descanso → Alongamento concha\n\n💡 <i>Mova-se suavemente e pare se algo doer. Ouça seu corpo.</i>` },
    },
  };
  return data[lang || "en"][key];
}

// ---------------------------------------------------------------------------
// AI Pilates routine generator
// ---------------------------------------------------------------------------
async function generatePilatesRoutine(goal, lang) {
  const goals = {
    core: { en: "deep core strengthening and powerhouse activation", es: "fortalecimiento profundo del núcleo y activación del centro de poder", pt: "fortalecimento profundo do core e ativação do powerhouse" },
    posture: { en: "posture correction and spinal alignment", es: "corrección de postura y alineación de la columna", pt: "correção de postura e alinhamento da coluna" },
    flexibility: { en: "full body flexibility and lengthening", es: "flexibilidad de cuerpo completo y alargamiento", pt: "flexibilidade de corpo inteiro e alongamento" },
    beginner: { en: "gentle beginner Pilates flow and body awareness", es: "flujo suave de Pilates para principiantes y conciencia corporal", pt: "fluxo suave de Pilates iniciante e consciência corporal" },
    toning: { en: "full body toning and muscle sculpting", es: "tonificación de cuerpo completo y esculpido muscular", pt: "tonificação de corpo inteiro e escultura muscular" },
    back: { en: "lower back pain relief and spine rehabilitation", es: "alivio del dolor de espalda y rehabilitación de la columna", pt: "alívio da dor lombar e reabilitação da coluna" },
  };

  const focus = goals[goal]?.[lang] || goals.core.en;

  const prompts = {
    en: `You are an expert Pilates coach for Asanai Pilates. Create a Pilates routine for: ${focus}. Level: beginner.\n\nVERY IMPORTANT: For each exercise, write a simple 1-sentence how-to in plain language that someone who has NEVER done Pilates can follow. No jargon. Describe exactly what to do with their body.\n\nFormat exactly:\nTITLE: [routine name]\nDURATION: [X min]\nDESCRIPTION: [2 warm encouraging sentences]\nEXERCISES:\n1. [Exercise name] — [reps or duration] — [How to do it: simple plain English body position and movement] — [main benefit]\n2. [Exercise name] — [reps or duration] — [How to do it: simple plain English body position and movement] — [main benefit]\n3. [Exercise name] — [reps or duration] — [How to do it: simple plain English body position and movement] — [main benefit]\n4. [Exercise name] — [reps or duration] — [How to do it: simple plain English body position and movement] — [main benefit]\n5. [Exercise name] — [reps or duration] — [How to do it: simple plain English body position and movement] — [main benefit]\nCUE: [one simple beginner coaching tip]\n\nExample of good exercise format:\n1. Pelvic Tilt — 10 reps — Lie on your back with knees bent and feet flat, gently press your lower back into the floor then release — strengthens deep core\n\nNo markdown, plain text only.`,
    es: `Eres un coach experto de Pilates para Asanai Pilates. Crea una rutina para: ${focus}. Nivel: principiante.\n\nMUY IMPORTANTE: Para cada ejercicio, escribe una instrucción simple de 1 oración en lenguaje sencillo que alguien que NUNCA ha hecho Pilates pueda seguir. Sin jerga. Describe exactamente qué hacer con el cuerpo.\n\nFormato exacto:\nTITULO: [nombre de rutina]\nDURACION: [X min]\nDESCRIPCION: [2 oraciones cálidas y alentadoras]\nEJERCICIOS:\n1. [Nombre] — [repeticiones o duración] — [Cómo hacerlo: posición y movimiento del cuerpo en lenguaje simple] — [beneficio principal]\n2. [Nombre] — [repeticiones o duración] — [Cómo hacerlo: posición y movimiento del cuerpo en lenguaje simple] — [beneficio principal]\n3. [Nombre] — [repeticiones o duración] — [Cómo hacerlo: posición y movimiento del cuerpo en lenguaje simple] — [beneficio principal]\n4. [Nombre] — [repeticiones o duración] — [Cómo hacerlo: posición y movimiento del cuerpo en lenguaje simple] — [beneficio principal]\n5. [Nombre] — [repeticiones o duración] — [Cómo hacerlo: posición y movimiento del cuerpo en lenguaje simple] — [beneficio principal]\nINDICACION: [un consejo simple de coaching para principiantes]\n\nEjemplo de formato correcto:\n1. Inclinación Pélvica — 10 repeticiones — Acuéstate boca arriba con rodillas dobladas y pies planos, presiona suavemente la espalda baja contra el suelo y suelta — fortalece el núcleo profundo\n\nSin markdown, solo texto plano.`,
    pt: `Você é um coach especialista em Pilates para o Asanai Pilates. Crie uma rotina para: ${focus}. Nível: iniciante.\n\nMUITO IMPORTANTE: Para cada exercício, escreva uma instrução simples de 1 frase em linguagem simples que alguém que NUNCA fez Pilates possa seguir. Sem jargão. Descreva exatamente o que fazer com o corpo.\n\nFormato exato:\nTITULO: [nome da rotina]\nDURACАО: [X min]\nDESCRICAO: [2 frases calorosas e encorajadoras]\nEXERCICIOS:\n1. [Nome] — [repetições ou duração] — [Como fazer: posição e movimento do corpo em linguagem simples] — [benefício principal]\n2. [Nome] — [repetições ou duração] — [Como fazer: posição e movimento do corpo em linguagem simples] — [benefício principal]\n3. [Nome] — [repetições ou duração] — [Como fazer: posição e movimento do corpo em linguagem simples] — [benefício principal]\n4. [Nome] — [repetições ou duração] — [Como fazer: posição e movimento do corpo em linguagem simples] — [benefício principal]\n5. [Nome] — [repetições ou duração] — [Como fazer: posição e movimento do corpo em linguagem simples] — [benefício principal]\nDICA: [uma dica simples de coaching para iniciantes]\n\nExemplo de formato correto:\n1. Inclinação Pélvica — 10 repetições — Deite de costas com joelhos dobrados e pés planos, pressione suavemente a lombar contra o chão e solte — fortalece o core profundo\n\nSem markdown, apenas texto simples.`,
  };

  const msg = await anthropic.messages.create({
    model: "claude-sonnet-4-6", max_tokens: 1000,
    messages: [{ role: "user", content: prompts[lang] || prompts.en }],
  });
  return msg.content[0].text;
}

function formatRoutine(raw, lang) {
  const keys = {
    en: ["TITLE:", "DURATION:", "DESCRIPTION:", "EXERCISES:", "CUE:", "Your exercises:", "Your Pilates Routine"],
    es: ["TITULO:", "DURACION:", "DESCRIPCION:", "EJERCICIOS:", "INDICACION:", "Tus ejercicios:", "Tu Rutina de Pilates"],
    pt: ["TITULO:", "DURACАO:", "DESCRICAO:", "EXERCICIOS:", "DICA:", "Seus exercícios:", "Sua Rotina de Pilates"],
  };
  const k = keys[lang] || keys.en;
  const lines = raw.split("\n").filter(l => l.trim());
  let out = `🏃 <b>${k[6]}</b>\n\n`;
  for (const line of lines) {
    if (line.startsWith(k[0])) out += `<b>${line.replace(k[0], "").trim()}</b>\n`;
    else if (line.startsWith(k[1])) out += `⏱ ${line.replace(k[1], "").trim()}\n\n`;
    else if (line.startsWith(k[2])) out += `${line.replace(k[2], "").trim()}\n\n`;
    else if (line.startsWith(k[3])) out += `<b>${k[5]}</b>\n`;
    else if (/^\d\./.test(line)) out += `${line}\n`;
    else if (line.startsWith(k[4])) out += `\n🎯 <i>${line.replace(k[4], "").trim()}</i>`;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Handlers
// ---------------------------------------------------------------------------
async function handleStart(chatId, firstName) {
  const user = getUser(chatId);
  if (!user.lang) {
    await sendMessage(chatId, `🌐 <b>Welcome to Asanai Pilates!</b>\nBienvenido · Bem-vindo\n\nChoose your language / Elige tu idioma / Escolha seu idioma:`, { reply_markup: langMenu() });
    return;
  }
  await sendMessage(chatId, tx(user).welcome(firstName || "friend"), { reply_markup: mainMenu(user) });
}

async function handleCallback(query) {
  const chatId = query.message.chat.id;
  const msgId = query.message.message_id;
  const data = query.data;
  const user = getUser(chatId);
  const pro = isProActive(user);
  const t = tx(user);

  await callTelegram("answerCallbackQuery", { callback_query_id: query.id });

  if (data === "menu_lang") {
    await editMessage(chatId, msgId, t.btn.changeLang, { reply_markup: langMenu() });
    return;
  }
  if (["lang_en", "lang_es", "lang_pt"].includes(data)) {
    user.lang = data.replace("lang_", "");
    const name = query.from?.first_name || "friend";
    await editMessage(chatId, msgId, tx(user).welcome(name), { reply_markup: mainMenu(user) });
    return;
  }
  if (data === "back_main") {
    const txt = { en: "What would you like to work on today?", es: "¿En qué te gustaría trabajar hoy?", pt: "No que você gostaria de trabalhar hoje?" };
    await editMessage(chatId, msgId, txt[user.lang] || txt.en, { reply_markup: mainMenu(user) });
    return;
  }
  if (data === "menu_plan") {
    await editMessage(chatId, msgId, t.chooseGoal, { reply_markup: goalMenu(user) });
    return;
  }
  if (data.startsWith("plan_")) {
    const goal = data.replace("plan_", "");
    await editMessage(chatId, msgId, t.generating);
    try {
      const raw = await generatePilatesRoutine(goal, user.lang);
      const formatted = formatRoutine(raw, user.lang);
      updateStreak(user);
      await editMessage(chatId, msgId, formatted + t.streakLabel(user.streak, user.sessions), {
        reply_markup: { inline_keyboard: [[{ text: t.btn.diffGoal, callback_data: "menu_plan" }], [{ text: t.btn.home, callback_data: "back_main" }]] },
      });
    } catch {
      await editMessage(chatId, msgId, t.error, { reply_markup: { inline_keyboard: [[{ text: t.btn.back, callback_data: "menu_plan" }]] } });
    }
    return;
  }
  if (data === "menu_classes") {
    await editMessage(chatId, msgId, pro ? t.classesTextPro : t.classesTextFree, { reply_markup: classesMenu(user) });
    return;
  }
  if (data.startsWith("class_") && data !== "class_locked") {
    const info = getClassInfo(data, user.lang);
    if (info) {
      await editMessage(chatId, msgId, `<b>${info.title}</b>\n\n${info.body}`, {
        reply_markup: { inline_keyboard: [[{ text: t.btn.done, callback_data: "class_done" }], [{ text: t.btn.allClasses, callback_data: "menu_classes" }]] },
      });
    }
    return;
  }
  if (data === "class_done") {
    updateStreak(user);
    await editMessage(chatId, msgId, t.sessionDone(user.streak, user.sessions), { reply_markup: { inline_keyboard: [[{ text: t.btn.home, callback_data: "back_main" }]] } });
    return;
  }
  if (data === "class_locked") {
    await editMessage(chatId, msgId, t.classLocked, {
      reply_markup: { inline_keyboard: [[{ text: t.btn.goPro, callback_data: "menu_upgrade" }], [{ text: t.btn.allClasses, callback_data: "menu_classes" }]] },
    });
    return;
  }
  if (data === "menu_streak") {
    await editMessage(chatId, msgId, t.streakMsg(user, pro), {
      reply_markup: { inline_keyboard: [[{ text: t.btn.newSession, callback_data: "menu_plan" }], [{ text: t.btn.home, callback_data: "back_main" }]] },
    });
    return;
  }
  if (data === "menu_upgrade") {
    await editMessage(chatId, msgId, t.upgradeText, {
      reply_markup: { inline_keyboard: [[{ text: t.btn.upgrade, callback_data: "do_upgrade" }], [{ text: t.btn.back, callback_data: "back_main" }]] },
    });
    return;
  }
  if (data === "do_upgrade") {
    const link = await createPayPalSubscriptionLink(chatId, user.lang);
    if (link) {
      await editMessage(chatId, msgId, t.paymentLink, {
        reply_markup: { inline_keyboard: [[{ text: "💳 PayPal — $7.99/month", url: link }], [{ text: t.btn.back, callback_data: "back_main" }]] },
      });
    } else {
      await editMessage(chatId, msgId, t.paymentError, { reply_markup: { inline_keyboard: [[{ text: t.btn.back, callback_data: "back_main" }]] } });
    }
    return;
  }
  if (data === "menu_profile") {
    await editMessage(chatId, msgId, t.proActive(new Date(user.proExpiry).toLocaleDateString()), { reply_markup: { inline_keyboard: [[{ text: t.btn.home, callback_data: "back_main" }]] } });
    return;
  }
}

// ---------------------------------------------------------------------------
// Vercel handler
// ---------------------------------------------------------------------------
module.exports = async function handler(req, res) {
  if (req.method === "GET") {
    const { action, user: userId } = req.query;
    if (action === "paypal_success" && userId) {
      const user = getUser(parseInt(userId));
      user.isPro = true;
      user.proExpiry = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
      await sendMessage(parseInt(userId), tx(user).paymentSuccess, { reply_markup: mainMenu(user) });
      return res.status(200).send(`<html><body style="font-family:sans-serif;text-align:center;padding:40px"><h2>🎉 Payment successful!</h2><p>Return to Telegram to enjoy Asanai Pilates Pro.</p></body></html>`);
    }
    if (action === "paypal_cancel" && userId) {
      return res.status(200).send(`<html><body style="font-family:sans-serif;text-align:center;padding:40px"><h2>Payment cancelled</h2><p>Return to Telegram and try again anytime.</p></body></html>`);
    }
    return res.status(200).json({ ok: true, app: "Asanai Pilates", status: "running" });
  }
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  try {
    const update = req.body;
    if (update.message) {
      const msg = update.message;
      const chatId = msg.chat.id;
      const text = msg.text || "";
      const firstName = msg.from?.first_name;
      const user = getUser(chatId);
      const t = tx(user);

      if (text === "/start") await handleStart(chatId, firstName);
      else if (text === "/lang") await sendMessage(chatId, t.btn.changeLang, { reply_markup: langMenu() });
      else if (text === "/plan") await sendMessage(chatId, t.chooseGoal, { reply_markup: goalMenu(user) });
      else if (text === "/classes") await sendMessage(chatId, isProActive(user) ? t.classesTextPro : t.classesTextFree, { reply_markup: classesMenu(user) });
      else if (text === "/streak") await sendMessage(chatId, t.streakMsg(user, isProActive(user)));
      else if (text === "/upgrade") await sendMessage(chatId, t.upgradeText, { reply_markup: { inline_keyboard: [[{ text: t.btn.upgrade, callback_data: "do_upgrade" }]] } });
      else if (text === "/help") {
        const help = {
          en: "/start — main menu\n/plan — Pilates routine\n/classes — browse classes\n/streak — your progress\n/upgrade — go Pro\n/lang — change language",
          es: "/start — menú principal\n/plan — rutina de Pilates\n/classes — clases\n/streak — tu progreso\n/upgrade — ir a Pro\n/lang — cambiar idioma",
          pt: "/start — menu principal\n/plan — rotina de Pilates\n/classes — aulas\n/streak — seu progresso\n/upgrade — ir para Pro\n/lang — mudar idioma",
        };
        await sendMessage(chatId, help[user.lang] || help.en);
      }
      else await handleStart(chatId, firstName);
    }
    if (update.callback_query) await handleCallback(update.callback_query);
    if (update.pre_checkout_query) await callTelegram("answerPreCheckoutQuery", { pre_checkout_query_id: update.pre_checkout_query.id, ok: true });
    res.status(200).json({ ok: true });
  } catch (err) {
    console.error("Webhook error:", err);
    res.status(200).json({ ok: true });
  }
};
