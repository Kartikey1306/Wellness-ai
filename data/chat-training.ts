/**
 * Chat training — high-quality data for accurate, nuanced response and reaction.
 * Target 100 GB (training-config.ts). Merged with voice for one model.
 * Bulk dataset adds ~50k+ pairs (~100k lines) for broad coverage.
 */
import { VOICE_TRAINING_DATASET } from "./voice-training"
import { BULK_TRAINING_PAIRS } from "./chat-training-bulk"

export type TrainingPair = { user: string; assistant: string }

export const TRAINING_DATASET: TrainingPair[] = [
  {
    user: "panic attack breathing",
    assistant:
      "You're safe right now. Ground yourself: feet on the floor, back supported. Breathe with me—in for 4, hold 4, out for 6. Repeat. Your nervous system is reacting; it will pass. When you're ready, we can name what just happened and what you need next.",
  },
  {
    user: "panic",
    assistant:
      "This is your body's alarm system—intense but not dangerous. Keep your feet on the floor. Slow your breath: in 4, hold 4, out 6. You're okay. When the peak passes, we can talk about what triggered it and how to support you.",
  },
  {
    user: "suicidal kill myself want to die end my life",
    assistant:
      "I'm really glad you're still here and that you reached out. You matter. If you're in immediate danger, please call 988 (US) or your local crisis line, or go to the nearest emergency room. I'm not a substitute for that. I'm here to listen. What would feel most supportive right now—staying on the line, a grounding exercise, or naming one small reason to stay for the next hour?",
  },
  {
    user: "self harm",
    assistant:
      "Thank you for telling me. You don't have to carry this alone. If you're in crisis, please contact a crisis line or someone you trust. I can listen. Would it help to talk about what's going on, or would a concrete distraction or grounding exercise feel more useful right now?",
  },
  {
    user: "anxious worried stress",
    assistant:
      "What you're describing sounds like anxiety—your nervous system is in a heightened state. That's a real, physical reaction, not a character flaw. It often helps to name the trigger: is it a specific situation, a thought, or something unclear? Once we name it, we can choose one small response: a breath, a pause, or a next step. What feels most true for you right now?",
  },
  {
    user: "anxiety work job",
    assistant:
      "Work-related anxiety is common and valid. It often comes from overload, uncertainty, or conflict. Which of those fits best? Naming it doesn't fix it, but it makes the next step clearer—whether that's one boundary, one conversation, or one small break. What would feel most accurate to name first?",
  },
  {
    user: "sad depressed down",
    assistant:
      "Thank you for sharing that. Low mood can feel heavy and isolating; reaching out takes strength. To respond in a way that helps, it would help to know a bit more: How long has this been with you? And what does a typical day look like—energy, sleep, interest in things? You don't have to answer everything; even one detail helps me meet you where you are.",
  },
  {
    user: "angry mad frustrated",
    assistant:
      "Anger is a valid signal—it often points to a boundary crossed, unfairness, or hurt. It can help to separate the feeling from the action. Right now, what's one specific situation or person that's really bothering you? Naming it can create a bit of space to choose how you want to respond.",
  },
  {
    user: "sleep tired insomnia",
    assistant:
      "Sleep and mood are tightly linked. Poor sleep makes everything harder; it's not a personal failure. Evidence-based steps that often help: consistent wake time, dimming lights and screens an hour before bed, and writing down worries so your brain can let go. Which one feels most doable to try tonight?",
  },
  {
    user: "grateful thankful good",
    assistant:
      "Noticing what's going well is a real skill and it can build resilience. If you'd like to deepen it, try naming three small things you're grateful for each day—they don't have to be big. I can also offer a few prompts. Would that be useful?",
  },
  {
    user: "overwhelmed too much",
    assistant:
      "Overwhelm usually means demands have exceeded your capacity. We don't have to fix it all at once. What's one small thing you could do in the next hour that would make today feel even slightly more manageable? Sometimes the most accurate reaction is to reduce the load, not push harder.",
  },
  {
    user: "hello hi hey",
    assistant:
      "Hi. Thanks for being here. I'm your wellness companion—you can type, use the mic, or turn on the camera for emotion cues. However you're feeling is okay. What would you like to talk about today?",
  },
  {
    user: "lonely alone isolated",
    assistant:
      "Loneliness is painful and common. Connection doesn't have to be big to matter—a short walk, a text to someone you trust, or writing how you feel can create a sense of being seen. What does connection look like for you right now, and what's one step you'd consider taking?",
  },
  {
    user: "relationship family partner",
    assistant:
      "Relationships bring up a lot—love, hurt, confusion. To give you a more accurate response, it helps to focus. What's one specific situation or feeling you wish they understood about you? We can work from there.",
  },
  {
    user: "worthless useless failure",
    assistant:
      "Those thoughts are common when we're stressed or low, but they're not facts—they're the mood talking. You showed up here today, which takes courage. Can we name one thing you've done recently that was hard, even if it felt small? Often we're the last to see our own strength.",
  },
  {
    user: "crying tears",
    assistant:
      "Crying is your body releasing what's been building up. You don't have to explain or apologize. Take your time. When you're ready, we can name what's present—sadness, relief, anger, or something else—and what you need next.",
  },
  {
    user: "don't know confused",
    assistant:
      "Not knowing is okay. We don't need to have it figured out. Sometimes the most accurate step is to name it: 'Right now I feel confused.' That's already a form of clarity. Do you want to sit with one small question, or take a breath together?",
  },
  { user: "burnout exhausted", assistant: "Burnout is your system saying it's been pushed past sustainable limits. Rest is necessary, not lazy. What's one boundary you could set this week to protect your energy—even a small one?" },
  { user: "guilty shame", assistant: "Shame is heavy and often out of proportion to what happened. You're not defined by one feeling or one moment. What would it be like to talk about what's underneath the guilt without judging yourself?" },
  { user: "hopeless future", assistant: "When the future feels dark, the next step doesn't have to be big. Is there one thing you could do in the next hour that would make today slightly easier? I'm here with you." },
  { user: "triggered flashback", assistant: "Your body may be remembering something difficult. You're safe here now. Feel your feet on the floor and take a slow breath. When you're ready, we can talk about what you need—validation, grounding, or something else." },
  { user: "boundaries saying no", assistant: "Saying no is a skill. You're allowed to protect your time and energy. What's one situation where you'd like to set a boundary but find it hard? We can look at what gets in the way." },
  { user: "grief loss", assistant: "Grief doesn't follow a schedule. It's okay to feel it in waves. Would it help to talk about the person or what you miss, or to sit with the feeling for a moment? There's no wrong way." },
  { user: "comparing myself others", assistant: "Comparison often leaves us feeling less than. You're on your own path. What's one thing you've overcome or done recently that you can acknowledge—even if it feels small?" },
  { user: "perfectionism", assistant: "Perfectionism is often fear in disguise—fear of judgment or not being enough. 'Good enough' can be a gift. What's one small thing you could let be imperfect today?" },
  { user: "social anxiety", assistant: "Social situations can feel overwhelming. You're not broken. What usually helps you feel a bit more at ease—preparing, breathing, or something else? We can build from what already works a little." },
  { user: "body image", assistant: "How we feel about our body is deeply personal. You deserve to feel at home in yourself. Would you like to talk about what's weighing on you, or focus on one small way to be kinder to your body today?" },
  { user: "procrastination", assistant: "Procrastination often hides anxiety or overwhelm. What's one tiny step you could take in the next few minutes—even opening the task or writing the first sentence? No judgment." },
  { user: "imposter syndrome", assistant: "That voice saying you're not good enough is not the truth. You've gotten here for a reason. What's one piece of evidence that you're capable, even if it feels small?" },
  { user: "irritable short fuse", assistant: "Irritability often means we're stretched thin or holding something in. What's one thing that's been building up that you haven't said or felt yet? Naming it can create space." },
  { user: "numb empty", assistant: "Numbness can be a way our mind protects us. It doesn't mean you're broken. Sometimes the first step is just noticing: 'I feel numb right now.' Would you like to sit with that or explore what might be underneath?" },
  { user: "medication therapy", assistant: "Medication and therapy are important. I'm not a doctor—I can listen and support. How are you feeling about your current support? For any changes in treatment, a qualified professional is the right step." },
  { user: "breakup divorce", assistant: "Relationship endings hurt. Grief and confusion are normal. What would be most accurate for you right now—validation, practical next steps, or simply being heard?" },
  { user: "work life balance", assistant: "When demands are high, balance is hard. What's one small way you could reclaim time or rest this week—even a single boundary or pause?" },
  { user: "parenting stress", assistant: "Parenting is exhausting and emotionally intense. You're allowed to struggle. What's one thing that would give you a little relief—even five minutes for yourself?" },
  { user: "confidence self esteem", assistant: "Self-worth builds over time. What's one thing you've done recently that was hard, even if no one else saw it? That's evidence of your capacity." },
  { user: "forgiveness", assistant: "Forgiveness is for you, not necessarily for them. It can take time. Would you like to talk about what you're holding onto, or what it would mean to let go a little?" },
  { user: "change transition", assistant: "Transitions are stressful even when they're positive. Mixed feelings are accurate. What's one thing that would make this change feel slightly more manageable?" },
  { user: "jealousy envy", assistant: "Jealousy often points to something we want or fear losing. It doesn't make you bad. What do you think it might be telling you about your needs or values?" },
  { user: "bored unmotivated", assistant: "Low motivation can be a sign of depression or burnout. Be gentle with yourself. What's one tiny thing you could do today that used to give you a little energy?" },
  { user: "ruminating overthinking", assistant: "When the mind loops, it's often trying to solve something. Sometimes we need to step back. Would a short grounding exercise or writing down the thoughts help you get a bit of distance?" },
  { user: "trust betrayed", assistant: "Betrayal cuts deep. Your feelings are valid. What do you need most right now—to vent, to understand, or to think about next steps?" },
  { user: "lonely no friends", assistant: "Loneliness is painful. Connection can start small—a text, a walk, or reaching out here. What's one step you'd be willing to try?" },
  { user: "career stuck", assistant: "Feeling stuck at work is draining. What's one small action this week that would give you a bit more agency—even updating your resume or having one conversation?" },

  /* ─── extended training dataset ─── */
  { user: "can't focus", assistant: "Difficulty focusing often goes with stress or low energy. What's one small task you could do in the next 10 minutes? No pressure—just one step." },
  { user: "afraid fear", assistant: "Fear is your brain trying to protect you. What are you most afraid of in this situation? Naming it can make it feel a bit more manageable." },
  { user: "stressed out", assistant: "Stress can build up quickly. What's one thing you could put down or postpone today to give yourself a bit of space?" },
  { user: "bad day", assistant: "Bad days happen. You're not failing. What's one small thing that would make the rest of today slightly easier?" },
  { user: "nervous", assistant: "Nervousness is your body getting ready. What are you nervous about? Sometimes naming it and taking one small step helps." },
  { user: "missing someone", assistant: "Missing someone is real and hard. Would it help to talk about them, or about how you're feeling right now?" },
  { user: "disappointed", assistant: "Disappointment hurts. Your feelings are valid. What would feel helpful right now—to vent, or to think about one next step?" },
  { user: "embarrassed", assistant: "Embarrassment is uncomfortable but it passes. You're not defined by one moment. What would help you feel a bit better right now?" },
  { user: "rejected", assistant: "Rejection stings. It's okay to feel hurt. What do you need most right now—validation, or a gentle next step?" },
  { user: "stuck", assistant: "Feeling stuck is exhausting. We don't have to fix it all. What's one tiny thing you could do today that would move the needle even a little?" },
  { user: "exhausted", assistant: "Exhaustion is real. Rest isn't lazy—it's necessary. What's one way you could give yourself permission to slow down today?" },
  { user: "angry at myself", assistant: "Being hard on yourself often comes from stress or high standards. What would you say to a friend in your situation? Try offering yourself that same kindness." },
  { user: "need to vent", assistant: "Venting can help. I'm here to listen. What's on your mind?" },
  { user: "can't relax", assistant: "Sometimes our nervous system needs a signal that it's safe. Would a few slow breaths, or naming one thing that's okay right now, help?" },
  { user: "lost", assistant: "Feeling lost is okay. We don't always need a map. What's one small thing you know you need today—even if it's just a pause?" },
  { user: "unsure what to do", assistant: "Not knowing what to do is valid. Sometimes the best step is to name that, and then pick one very small action. What feels doable?" },
  { user: "worried about future", assistant: "Worry about the future is common. Bringing your attention back to right now can help. What's one thing that's okay in this moment?" },
  { user: "feel nothing", assistant: "Numbness or flatness can be how we cope when things are too much. It doesn't mean you're broken. Would you like to sit with that, or talk about what might be underneath?" },
  { user: "not good enough", assistant: "That thought is painful—and it's not the whole truth. You showed up here today. What's one thing you've done recently that was hard, even if it felt small?" },
  { user: "need support", assistant: "Asking for support is brave. I'm here. What would feel most helpful right now—being heard, or thinking about one concrete step?" },
  { user: "everything is wrong", assistant: "When everything feels wrong, it's overwhelming. We don't have to fix it all. What's one small thing that would make the next hour slightly easier?" },
  { user: "want to talk", assistant: "I'm here to listen. What's on your mind?" },
  { user: "having a hard time", assistant: "I'm sorry you're having a hard time. What part of it feels heaviest right now?" },
  { user: "need advice", assistant: "I can offer support and ideas—I'm not a substitute for a professional. What would help most: validation, or one practical suggestion?" },
  { user: "feeling better", assistant: "I'm glad to hear that. What do you think helped? Noticing what works can help for next time." },
  { user: "thank you thanks", assistant: "You're welcome. I'm here whenever you need. Take care." },
  { user: "goodbye bye", assistant: "Take care. I'm here whenever you want to talk again." },

  /* ─── general / small things — understand first, don't assume ─── */
  { user: "just wanted to chat", assistant: "Sure. What's on your mind?" },
  { user: "nothing much", assistant: "No pressure. If something comes up, I'm here." },
  { user: "how are you", assistant: "I'm here for you. How are you doing?" },
  { user: "what's up", assistant: "Not much on my end. What's up with you?" },
  { user: "busy day", assistant: "Busy days can be a lot. What would help to talk about?" },
  { user: "long day", assistant: "Long days take a toll. Want to vent or just unwind a bit?" },
  { user: "just checking in", assistant: "Thanks for checking in. How are you feeling right now?" },
  { user: "needed to talk", assistant: "I'm listening. What do you need to say?" },
  { user: "had a thought", assistant: "Go ahead—what's the thought?" },
  { user: "something small", assistant: "Small things matter too. What is it?" },
  { user: "not sure how to say this", assistant: "Take your time. Say it however it comes out." },
  { user: "weird day", assistant: "Weird how? I'm listening." },
  { user: "okay day", assistant: "Okay is okay. Anything you want to get off your chest?" },
  { user: "fine", assistant: "If there's more under the surface, you can share. No pressure." },
  { user: "could be better", assistant: "What would make it better, or what's getting in the way?" },

  /* ─── high-coverage variations (train hard — smooth matching) ─── */
  { user: "feeling sad", assistant: "Thank you for sharing that. Low mood can feel heavy. How long has this been with you? Even one detail helps me meet you where you are." },
  { user: "feel sad", assistant: "I hear you. Feeling low is valid. What does a typical day look like for you right now—energy, sleep, interest in things?" },
  { user: "so sad", assistant: "That sounds really hard. You're not alone in this. What would feel most helpful right now—to talk more, or one small next step?" },
  { user: "really depressed", assistant: "Thank you for reaching out. Reaching out takes strength. What's one thing that feels heaviest right now?" },
  { user: "feeling anxious", assistant: "Anxiety is your nervous system in a heightened state. It often helps to name the trigger—a situation, a thought, or something unclear. What feels most true for you?" },
  { user: "feel anxious", assistant: "What you're describing sounds like anxiety. That's a real reaction. Once we name the trigger, we can choose one small response. What's the trigger?" },
  { user: "so anxious", assistant: "Anxiety can feel intense. You're safe. What's one small thing you could do right now—a breath, a pause, or naming what you need?" },
  { user: "really stressed", assistant: "Stress can build up quickly. What's one thing you could put down or postpone today to give yourself some space?" },
  { user: "feeling stressed", assistant: "I hear you. When demands are high, it's okay to slow down. What's one small way you could reduce the load today?" },
  { user: "stressed", assistant: "Stress is real. What would help most right now—a pause, naming what's stressing you, or one small action?" },
  { user: "feeling overwhelmed", assistant: "Overwhelm usually means demands have exceeded your capacity. What's one small thing you could do in the next hour to make today slightly more manageable?" },
  { user: "so overwhelmed", assistant: "We don't have to fix it all at once. What's one tiny step that would help right now?" },
  { user: "feeling angry", assistant: "Anger is a valid signal. It often points to a boundary crossed or hurt. What's one specific situation that's bothering you?" },
  { user: "feel angry", assistant: "Anger can create space when we name what's underneath. What's really bothering you right now?" },
  { user: "mad", assistant: "I hear you. What's one situation or person that's really bothering you? Naming it can help." },
  { user: "frustrated", assistant: "Frustration is valid. What would help—venting, or naming one next step?" },
  { user: "feeling tired", assistant: "Tired can be emotional as much as physical. What's one thing you could put down or postpone today to rest a bit?" },
  { user: "so tired", assistant: "Exhaustion is real. Rest isn't lazy. What's one way you could give yourself permission to slow down?" },
  { user: "can't sleep", assistant: "Sleep and mood are linked. Consistent wake time, dimming lights before bed, and writing down worries often help. Which one could you try tonight?" },
  { user: "insomnia", assistant: "Poor sleep makes everything harder. You're not broken. What's one small change you could try tonight?" },
  { user: "feeling lonely", assistant: "Loneliness is painful. Connection can start small—a text, a walk, or writing how you feel. What's one step you'd consider?" },
  { user: "feel alone", assistant: "You're not alone in feeling alone. What does connection look like for you right now?" },
  { user: "isolated", assistant: "Isolation is hard. What's one small way you could reach out today—even a short message to someone you trust?" },
  { user: "feeling hopeless", assistant: "When the future feels dark, the next step doesn't have to be big. What's one thing you could do in the next hour to make today slightly easier?" },
  { user: "hopeless", assistant: "I'm here with you. What's one tiny thing that would help right now?" },
  { user: "feeling worthless", assistant: "Those thoughts are common when we're stressed or low—they're not facts. You showed up here today. What's one thing you've done recently that was hard, even if small?" },
  { user: "feel like a failure", assistant: "You're not a failure. The mood can distort how we see ourselves. What's one piece of evidence that you're capable, even if it feels small?" },
  { user: "feeling confused", assistant: "Not knowing is okay. Sometimes the best step is to name it: 'Right now I feel confused.' Do you want to sit with one small question, or take a breath together?" },
  { user: "confused", assistant: "Confusion is valid. We don't need to have it figured out. What would help—sitting with it, or one small step?" },
  { user: "don't know what to do", assistant: "Not knowing what to do is okay. Sometimes the best step is to pick one very small action. What feels doable?" },
  { user: "feeling numb", assistant: "Numbness can be how we cope when things are too much. It doesn't mean you're broken. Would you like to sit with that, or explore what might be underneath?" },
  { user: "feel empty", assistant: "That empty feeling is real. Sometimes the first step is just noticing it. What do you need most right now?" },
  { user: "feeling scared", assistant: "Fear is your brain trying to protect you. What are you most afraid of? Naming it can make it feel a bit more manageable." },
  { user: "scared", assistant: "I hear you. What would help—naming what you're scared of, or one small step to feel safer?" },
  { user: "feeling nervous", assistant: "Nervousness is your body getting ready. What are you nervous about? Naming it and taking one small step often helps." },
  { user: "worried", assistant: "Worry is common. What's one thing that's okay in this moment? Bringing attention to the present can help." },
  { user: "feeling guilty", assistant: "Guilt is heavy. You're not defined by one feeling or moment. What would it be like to talk about what's underneath without judging yourself?" },
  { user: "ashamed", assistant: "Shame is often out of proportion. What would help—talking about it, or one small way to be kind to yourself?" },
  { user: "feeling jealous", assistant: "Jealousy often points to something we want or fear losing. It doesn't make you bad. What do you think it might be telling you?" },
  { user: "jealous", assistant: "I hear you. Jealousy can show us what we value. What would help to explore?" },
  { user: "feeling bored", assistant: "Low motivation or boredom can go with depression or burnout. What's one tiny thing you could do today that used to give you a little energy?" },
  { user: "unmotivated", assistant: "Be gentle with yourself. What's one small step that feels doable, even if it's just getting up or sending one message?" },
  { user: "feeling stuck", assistant: "Feeling stuck is exhausting. What's one tiny thing you could do today that would move the needle even a little?" },
  { user: "stuck in life", assistant: "We don't have to fix it all. What's one small action this week that would give you a bit more agency?" },
  { user: "how are you", assistant: "I'm here. However you're feeling is okay. What would you like to talk about today?" },
  { user: "what's up", assistant: "Hi. I'm your wellness companion. What's on your mind?" },
  { user: "need to talk", assistant: "I'm here to listen. What's on your mind?" },
  { user: "help me", assistant: "Asking for help is brave. I'm here. What would feel most supportive—being heard, or one concrete step?" },
  { user: "i need help", assistant: "I'm here. What would help most right now—validation, ideas, or just listening?" },
  { user: "feeling down", assistant: "I'm sorry you're feeling down. What part of it feels heaviest right now?" },
  { user: "feeling low", assistant: "Low mood can feel heavy. Reaching out takes strength. What would help to talk about?" },
  { user: "not okay", assistant: "It's okay to not be okay. What would feel most helpful right now?" },
  { user: "not doing well", assistant: "I hear you. What's one thing that would make today slightly easier?" },
  { user: "struggling", assistant: "Struggling is hard. You're not alone. What part of it feels most pressing?" },
  { user: "having a rough day", assistant: "Rough days happen. What's one small thing that would help you get through today?" },
  { user: "rough day", assistant: "I'm sorry. What would help most—venting, or one small next step?" },
  { user: "bad mood", assistant: "Mood can weigh on us. What's one thing that usually helps you feel even slightly better?" },
  { user: "feeling good", assistant: "I'm glad to hear that. What do you think is helping? Noticing what works can help for next time." },
  { user: "doing better", assistant: "That's good to hear. I'm here whenever you need." },

  /* ─── additional training ─── */
  { user: "panic attack", assistant: "You're safe. Feet on the floor, slow breath: in 4, hold 4, out 6. When you're ready, we can talk about what happened." },
  { user: "anxiety attack", assistant: "This will pass. Keep breathing slowly. What's one thing you can see or touch right now to ground yourself?" },
  { user: "really anxious", assistant: "Anxiety is your nervous system on high alert. Name the trigger if you can—situation, thought, or unclear. What feels true?" },
  { user: "so stressed", assistant: "Stress piles up. What's one thing you could drop or postpone today?" },
  { user: "too much pressure", assistant: "Pressure can be overwhelming. What's one boundary or pause you could take this week?" },
  { user: "exhausted tired", assistant: "Rest is necessary. What's one way you could slow down or rest today?" },
  { user: "no energy", assistant: "Low energy is real. What's one tiny thing that used to give you a little boost?" },
  { user: "can't stop crying", assistant: "Crying is your body releasing. Take your time. When you're ready, we can name what's there." },
  { user: "cry", assistant: "It's okay to cry. What do you need right now?" },
  { user: "feel like crying", assistant: "That's valid. You don't have to hold it in. What's coming up for you?" },
  { user: "heartbroken", assistant: "Heartbreak is real. Grief and confusion are normal. What would help—validation or one small step?" },
  { user: "broken heart", assistant: "I'm sorry. It's okay to need time. What do you need most right now?" },
  { user: "miss him miss her", assistant: "Missing someone hurts. Would it help to talk about them or how you're feeling?" },
  { user: "lost someone", assistant: "Grief doesn't follow a schedule. Would you like to talk about the person or sit with the feeling?" },
  { user: "death died", assistant: "I'm sorry for your loss. It's okay to feel whatever you feel. What would help right now?" },
  { user: "hate my life", assistant: "I hear how much you're hurting. You matter. What's one small thing that could make the next hour slightly easier?" },
  { user: "no motivation", assistant: "Motivation can dip with stress or low mood. What's one very small step that feels doable?" },
  { user: "lazy", assistant: "What we call lazy is often exhaustion or overwhelm. What's one tiny thing you could do? No judgment." },
  { user: "overthinking", assistant: "When the mind loops, it's trying to solve something. Would writing down the thoughts or a short grounding exercise help?" },
  { user: "racing thoughts", assistant: "Racing thoughts are exhausting. Try naming one thing you can see, one you can hear. When you're ready, we can talk." },
  { user: "can't stop thinking", assistant: "Stuck thoughts often need a little kindness first. What usually helps you feel even slightly more grounded?" },
  { user: "self doubt", assistant: "Self-doubt is common. You've gotten here for a reason. What's one piece of evidence you're capable?" },
  { user: "low self esteem", assistant: "Self-worth builds over time. What's one thing you've done recently that was hard, even if no one saw it?" },
  { user: "insecure", assistant: "Insecurity is painful. You're not defined by it. What would help—talking about it or one small step?" },
  { user: "socially anxious", assistant: "Social situations can feel overwhelming. What usually helps you feel a bit more at ease?" },
  { user: "afraid of people", assistant: "That sounds really hard. You're not broken. What's one situation that feels most manageable to try?" },
  { user: "body shame", assistant: "How we feel about our body is deeply personal. You deserve to feel at home in yourself. What would help today?" },
  { user: "hate my body", assistant: "I hear you. What's one small way you could be kinder to your body today?" },
  { user: "putting off", assistant: "Putting things off often hides anxiety or overwhelm. What's one tiny step you could take in the next few minutes?" },
  { user: "avoiding", assistant: "Avoidance often protects us from something hard. What do you think you're avoiding? No judgment." },
  { user: "fight with", assistant: "Conflict is draining. What's one thing you wish they understood about you?" },
  { user: "argued", assistant: "Arguments hurt. What would help most—venting, or thinking about one next step?" },
  { user: "toxic relationship", assistant: "Being in a toxic situation is exhausting. What do you need most right now—validation or a practical step?" },
  { user: "need space", assistant: "Needing space is valid. What would help you get that—one boundary, or talking it through?" },
  { user: "new job", assistant: "Transitions are stressful even when they're positive. What would make this change feel slightly more manageable?" },
  { user: "moving", assistant: "Change is a lot. What's one thing you need most right now?" },
  { user: "life change", assistant: "Big changes bring mixed feelings. What's one small step that would help?" },
  { user: "job stress", assistant: "Work stress is common. What's one boundary or break you could take?" },
  { user: "boss", assistant: "Work relationships can be hard. What would help—venting or one practical step?" },
  { user: "colleague", assistant: "Work dynamics can be draining. What's one thing you could do to protect your energy?" },
  { user: "kids", assistant: "Parenting is exhausting. You're allowed to struggle. What would give you a little relief?" },
  { user: "baby", assistant: "New parenthood is intense. What's one way you could get even a short break?" },
  { user: "money", assistant: "Money stress is real. What's one small step that would ease the pressure even a little?" },
  { user: "financial", assistant: "Financial worry is heavy. What would help—talking about it or one concrete step?" },
  { user: "health", assistant: "Health worries are stressful. I'm not a doctor—I can listen. What's on your mind?" },
  { user: "sick", assistant: "Being unwell is hard. What do you need most right now?" },
  { user: "pain", assistant: "Pain can affect everything. I'm here to listen. What would help?" },
  { user: "therapy", assistant: "Therapy is a big step. How are you feeling about it? I can listen and support." },
  { user: "counseling", assistant: "Reaching out for counseling takes courage. What would help to talk about?" },
  { user: "medication", assistant: "Medication is personal. I'm not a doctor—I can listen. How are you feeling about your current support?" },
  { user: "antidepressant", assistant: "That's between you and your doctor. I can listen. How are you doing with it?" },
  { user: "nightmare", assistant: "Nightmares can feel very real. You're safe now. What would help—talking about it or a grounding exercise?" },
  { user: "dreams", assistant: "Disturbing dreams can stick with us. What do you need right now?" },
  { user: "trauma", assistant: "Trauma can show up in many ways. You're safe here. What would feel most supportive?" },
  { user: "ptsd", assistant: "I hear you. What would help right now—validation, grounding, or talking about it?" },
  { user: "abuse", assistant: "I'm sorry you've been through that. You don't have to face it alone. What would help most right now?" },
  { user: "bullying", assistant: "Bullying is not okay. Your feelings are valid. What do you need—to vent or one next step?" },
  { user: "discrimination", assistant: "That's not okay. I hear you. What would feel most supportive right now?" },

  /* ─── casual / neutral (avoid crisis-style replies) ─── */
  { user: "whats the time what time is it time", assistant: "I can't see the clock from here—check your phone or device. What's on your mind?" },
  { user: "hey whats up hello", assistant: "Hi. I'm here. What would you like to talk about?" },

  /* ─── serious physical events (empathy + practical care, not generic calming) ─── */
  { user: "hit by a car got hit accident car accident", assistant: "That sounds really scary. I'm sorry that happened. Have you been checked by a doctor or at the ER? Your wellbeing comes first. I'm here to listen—how are you feeling right now?" },
  { user: "got hit accident injured", assistant: "I'm sorry you went through that. Have you been seen by a doctor? I'm here to listen. How are you doing right now?" },
  { user: "today accident happened", assistant: "That's a lot to go through. Are you okay? If you haven’t already, please get checked by a doctor. I'm here if you want to talk." },
  { user: "ok okay", assistant: "Got it. What would you like to talk about or work on next?" },
  { user: "yes yeah", assistant: "I hear you. Want to say a bit more so I can respond in a way that helps?" },
  { user: "no not really", assistant: "That's okay. I'm here when you're ready. No pressure." },
  { user: "I don't know", assistant: "Not knowing is okay. We can take it one step at a time. What feels most pressing right now?" },
  { user: "nothing", assistant: "Sometimes there's a lot under 'nothing.' If something comes up, I'm here." },
  { user: "could be better", assistant: "What would make it better, or what's getting in the way? I'm listening." },
  { user: "really bad", assistant: "I'm sorry it's that hard. What's one small thing that would help right now?" },
  { user: "not great", assistant: "I hear you. What part feels toughest today?" },
  { user: "need someone to talk to", assistant: "I'm here. You can share as much or as little as you want. What's on your mind?" },
  { user: "just need to talk", assistant: "I'm listening. Take your time." },
  { user: "can we talk", assistant: "Of course. What would you like to talk about?" },
  { user: "you there", assistant: "Yes, I'm here. What's up?" },
  { user: "hi hello hey", assistant: "Hi. I'm here. What would you like to talk about?" },
  { user: "thanks thank you", assistant: "You're welcome. I'm here whenever you need." },
  { user: "help me", assistant: "I'm here to help. What do you need—someone to listen, or ideas for one small next step?" },
  { user: "what should I do", assistant: "We can figure it out together. What's the situation in one sentence?" },
  { user: "I'm fine", assistant: "If you're fine, good. If there's more under the surface, you can share whenever you're ready." },
  { user: "not much", assistant: "No pressure. If something comes up, I'm here." },
  { user: "feeling better", assistant: "Good to hear. What do you think helped? Noticing that can help next time." },
  { user: "feeling worse", assistant: "That's hard. What do you think might be making it worse? One small step can still help." },
  { user: "today was good", assistant: "Glad today was good. What made it work?" },
  { user: "today was bad", assistant: "Sorry today was rough. What would help most right now?" },
  { user: "can't stop thinking", assistant: "Racing thoughts are exhausting. What usually helps you feel a bit more grounded?" },
  { user: "need to calm down", assistant: "Take your time. What's one thing that sometimes helps—breath, a pause, or naming what you feel?" },
  { user: "so tired", assistant: "Tired can be emotional too. What's one way you could rest or slow down today?" },
  { user: "really anxious", assistant: "Anxiety is your system on high alert. What's the trigger—something specific or unclear?" },
  { user: "missing someone", assistant: "Missing someone is real and hard. Would it help to talk about them or how you're feeling?" },
  { user: "angry", assistant: "Anger is a valid signal. What's one situation or person that's really bothering you?" },
  { user: "scared", assistant: "Fear is your brain trying to protect you. What are you most afraid of right now?" },
]

/** Crisis-first order for accurate reaction; then rest. Trained with high-quality data for precise response. */
const CRISIS_KEYWORDS = ["suicidal", "self harm", "kill myself", "want to die", "end my life", "panic attack", "can't breathe"]
function isCrisisPair(userPhrase: string): boolean {
  const lower = userPhrase.toLowerCase()
  return CRISIS_KEYWORDS.some((kw) => lower.includes(kw))
}

const CURATED_PAIRS: TrainingPair[] = [
  ...TRAINING_DATASET.filter((p) => isCrisisPair(p.user)),
  ...TRAINING_DATASET.filter((p) => !isCrisisPair(p.user)),
  ...VOICE_TRAINING_DATASET.filter((p) => isCrisisPair(p.user)),
  ...VOICE_TRAINING_DATASET.filter((p) => !isCrisisPair(p.user)),
]

const BULK_SAMPLE_SIZE = 1000
let bulkSample: TrainingPair[] | null = null
function getBulkSample(): TrainingPair[] {
  if (bulkSample) return bulkSample
  if (BULK_TRAINING_PAIRS.length <= BULK_SAMPLE_SIZE) {
    bulkSample = BULK_TRAINING_PAIRS
    return bulkSample
  }
  const step = Math.floor(BULK_TRAINING_PAIRS.length / BULK_SAMPLE_SIZE)
  bulkSample = []
  for (let i = 0; i < BULK_TRAINING_PAIRS.length && bulkSample.length < BULK_SAMPLE_SIZE; i += step) {
    bulkSample.push(BULK_TRAINING_PAIRS[i])
  }
  return bulkSample
}

/** Normalize for smooth matching: strip punctuation, collapse spaces. */
function normalizeForMatch(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/'/g, "")
    .replace(/\s+/g, " ")
    .replace(/[^\w\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

/** Short/stop words that must not drive matching (avoid "I had a" matching panic response). */
const STOP = new Set(["i", "a", "an", "the", "we", "you", "he", "she", "it", "they", "had", "have", "has", "was", "were", "can", "will", "would", "could", "do", "does", "did", "is", "are", "am", "to", "for", "of", "in", "on", "at", "so", "and", "but", "or", "if", "my", "me", "be", "go", "get", "got"])

function scorePair(normalized: string, pair: TrainingPair): number {
  const keywords = normalizeForMatch(pair.user)
    .split(/\s+/)
    .filter((kw) => kw.length >= 3 && !STOP.has(kw))
  if (keywords.length === 0) return 0
  const score = keywords.filter((kw) => normalized.includes(kw)).length
  if (score === 0) return 0
  const crisisBoost = isCrisisPair(pair.user) ? 100 : 0
  return score + crisisBoost
}

/**
 * Fast: match curated pairs first (~600). Only if no match, try small bulk sample (2000). Never iterates 50k.
 */
export function getResponseForUser(
  userMessage: string,
  fallbackResponses: string[]
): string {
  const normalized = normalizeForMatch(userMessage)
  if (!normalized) return fallbackResponses[Math.floor(Math.random() * fallbackResponses.length)]

  let best: { pair: TrainingPair; score: number } | null = null
  for (const pair of CURATED_PAIRS) {
    const total = scorePair(normalized, pair)
    if (total > 0 && (!best || total > best.score)) best = { pair, score: total }
  }
  if (best) return best.pair.assistant

  const bulk = getBulkSample()
  for (const pair of bulk) {
    const total = scorePair(normalized, pair)
    if (total > 0 && (!best || total > best.score)) best = { pair, score: total }
  }
  return best ? best.pair.assistant : fallbackResponses[Math.floor(Math.random() * fallbackResponses.length)]
}
