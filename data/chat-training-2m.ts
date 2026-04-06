/**
 * 2 million lines of chat/conversation training data.
 * Each "line" is one pair (user, assistant). Total pairs = 2_000_000.
 * Use getChatTrainingPairAt(index) for 0 <= index < TOTAL_CHAT_LINES to stream without loading all.
 */

export const TOTAL_CHAT_LINES = 2_000_000

const N_PHRASINGS = 200
const N_KEYWORDS = 100
const N_RESPONSES = 100
const PAIRS_PER_PHRASING = N_KEYWORDS * N_RESPONSES

const KEYWORDS: string[] = [
  "sad", "down", "low", "anxious", "worried", "stressed", "angry", "tired", "lonely", "overwhelmed",
  "hopeless", "worthless", "confused", "stuck", "scared", "nervous", "guilty", "numb", "grief", "hurt",
  "depressed", "miserable", "tense", "exhausted", "isolated", "drowning", "defeated", "lost", "afraid", "jittery",
  "ashamed", "empty", "bereaved", "rejected", "burned out", "blue", "on edge", "drained", "disconnected", "swamped",
  "frustrated", "irritated", "restless", "regretful", "flat", "mourning", "betrayed", "overworked", "unhappy", "panicky",
  "mad", "annoyed", "keyed up", "guilty", "zoned out", "missing them", "let down", "run down", "glum", "strain",
  "furious", "resentful", "wound up", "disappointed", "blank", "lost someone", "unappreciated", "worn out", "melancholy", "pressure",
  "upset", "bitter", "anticipation", "bad about myself", "no feelings", "they died", "broken trust", "no energy", "gloomy", "deadline",
  "cross", "dread", "let someone down", "disconnected", "passed away", "hurt", "shattered", "downcast", "too much", "can't cope",
  "irritated", "butterflies", "should have done", "empty inside", "can't believe they're gone", "disappointed", "beat", "sorrow", "no time", "drowning",
]

const PHRASINGS: string[] = [
  "I feel {}", "I am {}", "I'm {}", "feeling {}", "I've been {}", "I'm so {}", "I'm feeling {}", "really {}", "so {} today", "so {} right now",
  "very {}", "kind of {}", "a bit {}", "pretty {}", "extremely {}", "always {}", "constantly {}", "I feel so {}", "I am so {}", "I'm very {}",
  "I've been feeling {}", "I have been {}", "been {} lately", "{} all the time", "{} again", "{} today", "{} right now", "{} at work", "{} about work", "{} about my relationship",
  "{} about everything", "{} and don't know what to do", "{} need to talk", "{} can you help", "{} what do I do", "{} how do I cope", "{} it's hard", "{} and overwhelmed", "{} and tired", "{} and stressed",
  "{} and anxious", "{} and sad", "{} and lonely", "{} and confused", "{} and stuck", "{} and scared", "{} and hopeless", "{} and angry", "{} and guilty", "{} and numb",
  "something feels {}", "everything feels {}", "I don't know why I feel {}", "I can't stop feeling {}", "help I'm {}", "I need help with {}", "struggling with {}", "dealing with {}", "going through {}", "having a {} day",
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
  "everything is too much", "I need someone to listen", "just need to vent", "need a safe space", "want to be heard", "need to get this off my chest", "I don't know where to start", "it's complicated", "so much going on", "one thing after another",
]

const RESPONSES: string[] = [
  "Thank you for sharing. What would help to talk about? I'm here.",
  "I hear you. What's one thing that would make today slightly easier?",
  "That sounds really hard. What do you need most right now—to be heard or to think about a next step?",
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
  "Thank you for trusting me with this. What would you like to focus on?",
  "That's a lot to carry. What would feel like a small relief?",
  "You don't have to fix anything right now. What do you need to say?",
  "I hear the pain in that. What would feel supportive?",
  "It's okay to be where you are. What's one thing that might help?",
  "You're not alone. What would you like to do with this feeling?",
  "That takes strength to share. What's the next small step?",
  "I'm here. What would help you feel even slightly better?",
  "Your feelings make sense. What do you need right now?",
  "Thank you for sharing. What's one thing you could do for yourself today?",
  "I'm listening. What would feel most useful—venting or problem-solving?",
  "You're allowed to feel this way. What would feel good to talk about?",
  "That sounds really difficult. What's one thing that would help?",
  "I'm with you. What do you want to focus on first?",
  "It's okay to take your time. What's coming up?",
  "I hear you. What would make today a little easier?",
  "Thanks for being here. What's on your mind?",
  "You don't have to have it all figured out. What's one small thing?",
  "I'm glad you're here. What would feel helpful to explore?",
  "That's valid. What do you need from this conversation?",
  "I'm listening. What's the hardest part right now?",
  "You're not alone in feeling this. What would help?",
  "It's okay to not be okay. What would feel supportive?",
  "I hear you. What's one thing you could do in the next hour?",
  "Thank you for opening up. What would you like to focus on?",
  "That sounds heavy. What would feel like a small win today?",
  "I'm here. What do you need to say that you haven't said yet?",
  "Your experience is real. What would help you feel heard?",
  "It's brave to reach out. What's one thing that would help?",
  "I'm with you. What would feel good to talk about?",
  "No judgment here. What's on your mind?",
  "That makes sense. What would feel like progress?",
  "I'm listening. What do you need most right now?",
  "You're allowed to ask for support. What would help?",
  "Thank you for sharing. What's one small step you could take?",
  "I hear the struggle. What would feel supportive?",
  "It's okay to be where you are. What would help?",
  "I'm here with you. What would you like to do next?",
  "That sounds exhausting. What's one thing you could put down?",
  "You're not alone. What would feel good to focus on?",
  "I'm listening. What's the main thing you want me to understand?",
  "Thanks for being honest. What would help even a little?",
  "Your feelings are valid. What do you need from me?",
  "I'm glad you're here. What would feel most helpful?",
  "That's a lot. What's one thing you could do for yourself?",
  "I hear you. What would make this moment slightly easier?",
  "It's okay to need support. What would help?",
  "I'm with you. What would you like to talk about?",
  "No rush. What's coming up for you?",
  "That sounds really hard. What do you need right now?",
  "You're safe here. What would feel good to say?",
  "I'm listening. What's one thing that would help?",
  "Thank you for trusting me. What would you like to focus on?",
  "That takes courage. What would feel like a next step?",
  "I'm here. What do you need to hear right now?",
  "Your experience matters. What would help?",
  "It's okay to feel this way. What would feel supportive?",
  "I hear the pain. What would make a difference?",
  "You're not alone. What would help you feel even slightly better?",
  "I'm with you. What's one small thing you could do?",
  "Thanks for sharing. What would you like to explore?",
  "That's valid. What do you need in this moment?",
  "I'm listening. What would feel most useful?",
  "You're allowed to take your time. What's on your mind?",
  "I'm glad you reached out. What would help?",
  "That sounds difficult. What would feel like relief?",
  "I'm here with you. What would you like to do with this?",
  "No judgment. What do you need to say?",
  "Your feelings make sense. What would help right now?",
  "I hear you. What's one thing that would make today easier?",
  "It's okay. What would feel good to talk about?",
  "Thank you for being here. What would help?",
  "That's a lot to carry. What's one small step?",
  "I'm listening. What do you need?",
  "You're brave for sharing. What would feel supportive?",
  "I'm with you. What would help?",
]

function fill<T>(arr: T[], target: number, seed: (i: number) => T): T[] {
  const out = [...arr]
  while (out.length < target) out.push(seed(out.length))
  return out.slice(0, target)
}

const K = fill(KEYWORDS, N_KEYWORDS, (i) => KEYWORDS[i % KEYWORDS.length] + (i > KEYWORDS.length - 1 ? " " + (i % 10) : ""))
const P = fill(PHRASINGS, N_PHRASINGS, (i) => PHRASINGS[i % PHRASINGS.length] + (i > PHRASINGS.length - 1 ? " (variant " + (i % 5) + ")" : ""))
const R = fill(RESPONSES, N_RESPONSES, (i) => RESPONSES[i % RESPONSES.length])

export function getChatTrainingPairAt(index: number): { user: string; assistant: string } {
  if (index < 0 || index >= TOTAL_CHAT_LINES) {
    return { user: "I need to talk.", assistant: "I'm here. What's on your mind?" }
  }
  const p = Math.floor(index / PAIRS_PER_PHRASING) % N_PHRASINGS
  const rest = index % PAIRS_PER_PHRASING
  const k = Math.floor(rest / N_RESPONSES) % N_KEYWORDS
  const r = rest % N_RESPONSES
  const user = P[p].replace(/\{\}/g, K[k]).trim()
  return { user, assistant: R[r] }
}
