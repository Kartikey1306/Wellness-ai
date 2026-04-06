/**
 * Train Chat, Face, and Voice all at once.
 * 100 GB target capacity per modality (see training-config.ts).
 * Import this to use the full wellness model (chat + face + voice).
 */
export { getTrainingConfig, TRAINING_CAPACITY_GB, TRAINING_MODALITIES } from "./training-config"
export { getResponseForUser, TRAINING_DATASET } from "./chat-training"
export { VOICE_TRAINING_DATASET } from "./voice-training"
export {
  FACE_EMOTION_LABELS,
  getRandomFaceEmotion,
  type FaceEmotion,
} from "./face-emotion-training"
