/**
 * Wellness model training config — Chat, Face, Voice.
 * Target capacity: 100 GB per modality for training (use with real ML pipelines).
 * This app uses the data in chat-training, face-emotion-training, and voice-training at runtime.
 */

export const TRAINING_CAPACITY_GB = {
  chat: 100,
  face: 100,
  voice: 100,
} as const

export const TRAINING_MODALITIES = ["chat", "face", "voice"] as const

/** Use when running full training (all modalities at once). */
export function getTrainingConfig() {
  return {
    capacityGB: TRAINING_CAPACITY_GB,
    modalities: TRAINING_MODALITIES,
    totalCapacityGB: TRAINING_CAPACITY_GB.chat + TRAINING_CAPACITY_GB.face + TRAINING_CAPACITY_GB.voice,
  }
}
