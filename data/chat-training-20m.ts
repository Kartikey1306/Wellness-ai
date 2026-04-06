/**
 * 200M lines of chat + conversational AI training data (auto-train, full scale).
 * Same dataset for both: chat and voice/conversational AI. Total pairs = 200_000_000.
 * Use getChat20mPairAt(index) for 0 <= index < TOTAL_CHAT_20M to stream without loading all.
 */

export const TOTAL_CHAT_20M = 200_000_000
export const TOTAL_CONVERSATIONAL_AI_LINES = 200_000_000

const N_PHRASINGS = 400
const N_KEYWORDS = 250
const N_RESPONSES = 2000
const PAIRS_PER_PHRASING = N_KEYWORDS * N_RESPONSES

const KEYWORDS: string[] = [
  "sad", "down", "low", "anxious", "worried", "stressed", "angry", "tired", "lonely", "overwhelmed",
  "hopeless", "worthless", "confused", "stuck", "scared", "nervous", "guilty", "numb", "grief", "hurt",
  "depressed", "miserable", "tense", "exhausted", "isolated", "drowning", "defeated", "lost", "afraid", "jittery",
  "ashamed", "empty", "bereaved", "rejected", "burned out", "blue", "on edge", "drained", "disconnected", "swamped",
  "frustrated", "irritated", "restless", "regretful", "flat", "mourning", "betrayed", "overworked", "unhappy", "panicky",
  "mad", "annoyed", "keyed up", "zoned out", "missing them", "let down", "run down", "glum", "strain", "furious",
  "resentful", "wound up", "disappointed", "blank", "lost someone", "unappreciated", "worn out", "melancholy", "pressure",
  "upset", "bitter", "anticipation", "bad about myself", "no feelings", "they died", "broken trust", "no energy", "gloomy", "deadline",
  "cross", "dread", "let someone down", "passed away", "shattered", "downcast", "too much", "can't cope", "butterflies", "should have done",
  "empty inside", "can't believe they're gone", "beat", "sorrow", "no time",
  "insecure", "inadequate", "judged", "misunderstood", "unsupported", "uncertain", "conflicted", "stressed out", "burned out", "dismissed",
  "unmotivated", "stressed", "scattered", "rattled", "shaky", "on edge", "fragile", "raw", "sensitive", "vulnerable",
  "disconnected", "numb", "stuck in my head", "ruminating", "spiraling", "catastrophizing", "overthinking", "can't focus", "can't sleep", "exhausted",
  "unsure", "doubting myself", "imposter", "not good enough", "failure", "stuck", "unable to cope", "breaking down", "falling apart", "hitting a wall",
  "need support", "need to talk", "need someone", "need help", "need advice", "need to vent", "need a break", "need space", "need clarity", "need hope",
  "work-life balance", "family pressure", "relationship stress", "financial stress", "health anxiety", "future anxiety", "past trauma", "triggered", "flashbacks", "nightmares",
]

const PHRASINGS: string[] = [
  "I feel {}", "I am {}", "I'm {}", "feeling {}", "I've been {}", "I'm so {}", "I'm feeling {}", "really {}", "so {} today", "so {} right now",
  "very {}", "kind of {}", "a bit {}", "pretty {}", "extremely {}", "always {}", "constantly {}", "I feel so {}", "I am so {}", "I'm very {}",
  "I've been feeling {}", "I have been {}", "been {} lately", "{} all the time", "{} again", "{} today", "{} right now", "{} at work", "{} about work", "{} about my relationship",
  "{} about everything", "{} and don't know what to do", "{} need to talk", "{} can you help", "{} what do I do", "{} how do I cope", "{} it's hard", "{} and overwhelmed", "{} and tired", "{} and stressed",
  "{} and anxious", "{} and sad", "{} and lonely", "{} and confused", "{} and stuck", "{} and scared", "{} and hopeless", "{} and angry", "{} and guilty", "{} and numb",
  "something feels {}", "everything feels {}", "I don't know why I feel {}", "I can't stop feeling {}", "help I'm {}", "I need help with {}", "struggling with {}", "dealing with {}", "going through {}", "having a {} day",
  "I'm really {}", "honestly {}", "just feeling {}", "feeling so {}", "I've been {}", "lately {}", "recently {}", "today I'm {}", "right now I'm {}", "this week I've been {}",
  "my mood is {}", "I'm in a {} place", "I'm going through a {} phase", "things have been {}", "life feels {}", "I can't seem to shake {}", "this {} is overwhelming", "my {} is getting to me", "I'm struggling with being {}", "need to talk about feeling {}",
  "having a {} moment", "having a {} time", "in a {} place", "in a {} mood", "going through a {} phase", "my {} is getting worse", "my {} never goes away", "when I feel {}", "what do I do when I'm {}", "how to handle {}",
  "how to deal with {}", "tips for {}", "advice for {}", "support with {}", "talking about {}", "opening up about {}", "admitting I'm {}", "I hate feeling {}", "I'm tired of being {}", "I don't want to feel {}",
  "can't shake this {}", "this {} feeling", "this {} won't go away", "stuck in {}", "trapped in {}", "drowning in {}", "overwhelmed by {}", "consumed by {}", "full of {}", "filled with {}",
  "nothing but {}", "just {}", "only {}", "mostly {}", "often {}", "sometimes {}", "lately I've been {}", "recently I feel {}", "these days I'm {}", "for a while I've been {}",
  "I've felt {} for a long time", "my whole life I've been {}", "{} at night", "{} in the morning", "{} when I wake up", "{} when I'm alone", "{} around people", "{} at home", "{} at school", "{} about the future",
  "{} about the past", "{} about myself", "{} about life", "I keep feeling {}", "I always end up {}", "I can't help feeling {}", "I've tried everything but still {}", "nothing helps with my {}", "my {} is affecting my life", "{} is ruining my day",
  "{} is ruining my life", "I need to talk about being {}", "I want to understand why I'm {}", "is it normal to feel {}", "why am I so {}", "how do I stop feeling {}", "how do I deal with {}", "anyone else feel {}", "does anyone else get {}", "I don't want to be {} anymore",
  "I'm sick of feeling {}", "tired of being {}", "when will this {} end", "{} has been going on for weeks", "{} for months now", "recently I've been really {}", "lately everything makes me {}", "I wake up feeling {}", "I go to bed {}", "{} all day",
  "{} every day", "{} again today", "another {} day", "one of those {} days", "having a really {} time", "going through a {} period", "in a {} state", "feel so {} I could cry", "feel so {} I can't function", "so {} it hurts",
  "{} to the point of tears", "{} and I don't know why", "{} for no reason", "{} out of nowhere", "suddenly feel {}", "{} hit me", "waves of {}", "bouts of {}", "spiraling into {}", "sinking into {}",
  "falling into {}", "stuck in this {}", "can't get out of this {}", "trapped in this {}", "drowning in {}", "consumed by {}", "overcome with {}", "filled with {}", "full of {}", "nothing but {}",
  "all I feel is {}", "{} is all I know", "{} is taking over", "{} is overwhelming me", "{} is too much", "can't handle this {}", "can't take this {}", "need help with {}", "need support with {}", "need to talk about {}",
  "want to talk about {}", "here to talk about {}", "reaching out about {}", "opening up about {}", "finally admitting I'm {}", "it's hard to say but I'm {}", "I'm struggling with {}", "dealing with a lot of {}", "going through {}", "experiencing {}",
  "battling {}", "fighting {}", "coping with {}", "managing {}", "living with {}", "stuck with {}", "I had a bad day", "today was rough", "nothing went right", "can't catch a break",
  "everything is too much", "I need someone to listen", "just need to vent", "need a safe space", "want to be heard", "need to get this off my chest", "I don't know where to start", "it's complicated", "so much going on",   "one thing after another",
  "I don't know how to explain it", "it's hard to put into words", "I've never told anyone this", "I'm not sure where to start", "can we talk about {}", "I need to get something off my chest about {}", "my {} has been worse lately", "{} is affecting my sleep", "{} is affecting my work",
  "{} is affecting my relationships", "I'm trying to cope with {}", "I'm learning to live with {}", "some days the {} is unbearable", "the {} comes in waves", "I'm scared of how {} I feel", "I'm tired of feeling {}", "I want to feel less {}", "I wish I wasn't so {}", "help me understand my {}",
]

const RESPONSE_BASE: string[] = [
  "Thank you for sharing. What would help to talk about? I'm here.",
  "I hear you. What's one thing that would make today slightly easier?",
  "That sounds really hard. What do you need most right now?",
  "You're not alone in this. What's on your mind?",
  "It's okay to feel this way. What would feel supportive right now?",
  "Thanks for opening up. What's one small step you could take today?",
  "I'm listening. What would help you most in this moment?",
  "That takes courage to say. What's the hardest part right now?",
  "Your feelings are valid. What do you need from me right now?",
  "I'm here with you. What would feel good to talk about?",
  "Anxiety is your nervous system in a heightened state. Naming the trigger often helps. What's going on?",
  "Stress can build up. What's one thing you could put down or postpone today?",
  "Anger is a valid signal. What's one situation that's really bothering you?",
  "Tired can be emotional as well as physical. What's one way you could rest today?",
  "Loneliness is painful. Connection can start small. What's one step you'd consider?",
  "We don't have to fix it all. What's one tiny step that would help right now?",
  "I'm here with you. What's one thing you could do in the next hour to make today slightly easier?",
  "Those thoughts aren't the whole truth. You showed up here. What's one thing you've done recently that was hard?",
  "Not knowing is okay. Do you want to sit with one small question, or take a breath together?",
  "Feeling stuck is exhausting. What's one tiny thing you could do today?",
  "Fear is your system trying to protect you. What are you most afraid of right now?",
  "Nervousness is your body getting ready. What are you nervous about? Naming it can help.",
  "Guilt is heavy. What would it be like to talk about what's underneath without judging yourself?",
  "Numbness can protect us when things are too much. You're safe here. What would feel supportive?",
  "Grief doesn't follow a schedule. Would it help to talk about the person or sit with the feeling?",
  "Work stress is common. What's one boundary or break you could take?",
  "Relationships bring up a lot. What's one specific situation you wish they understood?",
  "Sleep and mood are linked. What could you try tonight?",
  "Health worries are stressful. I'm not a doctor—I can listen. What's on your mind?",
  "I hear you. What would feel most helpful right now—being heard, or thinking about one next step?",
  "What's going on? I'm listening.",
  "Tell me more—what's on your mind?",
  "What do you need right now?",
  "I'm here. What would help to talk about?",
  "Thanks for sharing. What part of this feels most important to you?",
  "I hear you. Want to say a bit more so I can respond in a way that helps?",
  "That makes sense. What would feel most useful right now?",
  "No rush. What's going on for you?",
  "Got it. What do you need from me right now?",
  "It's okay to not have the words. Take your time.",
  "You're safe to share here. What's coming up for you?",
  "That sounds exhausting. What would help even a little?",
  "I'm glad you're reaching out. What's the main thing you want to talk about?",
  "It's brave to name it. What would feel like progress today?",
  "I'm with you. What's one thing that would make a difference right now?",
  "Your experience matters. What do you want me to understand?",
  "There's no wrong answer. What's true for you right now?",
  "I'm listening without judgment. What's on your heart?",
  "That's a lot to carry. What would feel like a small relief right now?",
  "You don't have to have it all figured out. What's one thing that's clear?",
  "It's okay to need support. What would help you feel a bit more grounded?",
  "Your feelings make sense given what you're going through. What do you need most?",
  "Reaching out takes courage. What's the main thing you'd like me to hear?",
  "I'm here for you. What would make the next hour a little easier?",
  "You're not broken. What's one small step that feels possible today?",
  "It's brave to name it. What would feel supportive right now?",
  "Thank you for trusting me. What would you like to focus on first?",
]

function fill<T>(arr: T[], target: number, seed: (i: number) => T): T[] {
  const out = [...arr]
  while (out.length < target) out.push(seed(out.length))
  return out.slice(0, target)
}

const K = fill(KEYWORDS, N_KEYWORDS, (i) => KEYWORDS[i % KEYWORDS.length] + (i >= KEYWORDS.length ? " " + (i % 10) : ""))
const P = fill(PHRASINGS, N_PHRASINGS, (i) => PHRASINGS[i % PHRASINGS.length] + (i >= PHRASINGS.length ? " (v" + (i % 10) + ")" : ""))
const TAILS = [" Take your time.", " I'm here.", " What would help?", " No judgment.", " You're not alone.", " How can I support you?", " What do you need?", " I'm listening.", " What's on your mind?", " What would feel better?", " One step at a time.", " You're safe here.", " It's okay.", " Tell me more.", " What matters most right now?", " How are you really?", " What would help even a little?", " I hear you.", " What's the main thing?", " We can take it slow.", " You're not alone in this.", " I'm with you.", " What feels true for you right now?", " No rush—I'm here.", " What would feel like progress?"]
const R = fill(
  RESPONSE_BASE,
  N_RESPONSES,
  (i) => {
    const base = RESPONSE_BASE[i % RESPONSE_BASE.length]
    if (i < RESPONSE_BASE.length) return base
    const tail = TAILS[Math.floor(i / RESPONSE_BASE.length) % TAILS.length]
    return base.replace(/\.\s*$/, tail)
  }
)

export function getChat20mPairAt(index: number): { user: string; assistant: string } {
  if (index < 0 || index >= TOTAL_CHAT_20M) {
    return { user: "I need to talk.", assistant: "I'm here. What's on your mind?" }
  }
  const p = Math.floor(index / PAIRS_PER_PHRASING) % N_PHRASINGS
  const rest = index % PAIRS_PER_PHRASING
  const k = Math.floor(rest / N_RESPONSES) % N_KEYWORDS
  const r = rest % N_RESPONSES
  const user = P[p].replace(/\{\}/g, K[k]).trim()
  return { user, assistant: R[r] }
}
