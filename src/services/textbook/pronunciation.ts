import type { Accent, Word } from '../../types/textbook'

const languageByAccent = { uk: 'en-GB', us: 'en-US' }
type Pronounceable = Pick<Word, 'word' | 'audios'>

export function createPronunciationPlayer() {
  let stopCurrent: (() => void) | undefined

  function stop() {
    const cancel = stopCurrent
    stopCurrent = undefined
    cancel?.()
  }

  function speak(word: Pronounceable, accent: Accent, onError: (message: string) => void, onPlayed: (() => void) | undefined, audioFailed: boolean) {
    if (!('speechSynthesis' in window) || !('SpeechSynthesisUtterance' in window)) {
      onError(audioFailed ? '音频播放失败，当前浏览器也没有可用的合成语音。' : '当前浏览器暂无可用发音。')
      return
    }

    const reportFailure = () => onError('浏览器语音播放失败，请检查设备的语音设置。')
    try {
      const utterance = new SpeechSynthesisUtterance(word.word)
      utterance.lang = languageByAccent[accent]
      const stopSpeech = () => {
        utterance.onerror = null
        utterance.onend = null
        window.speechSynthesis.cancel()
      }
      utterance.onerror = () => {
        if (stopCurrent === stopSpeech) reportFailure()
      }
      utterance.onend = () => {
        if (stopCurrent !== stopSpeech) return
        stopCurrent = undefined
        onPlayed?.()
      }
      stopCurrent = stopSpeech
      window.speechSynthesis.speak(utterance)
    } catch {
      reportFailure()
    }
  }

  function play(word: Pronounceable, accent: Accent, onError: (message: string) => void, onPlayed?: () => void) {
    stop()
    const source = word.audios?.[accent]
    if (!source) {
      speak(word, accent, onError, onPlayed, false)
      return
    }

    try {
      const audio = new Audio(new URL(source, new URL(import.meta.env.BASE_URL, window.location.href)).href)
      const handleError = () => {
        if (stopCurrent !== stopAudio) return
        stop()
        speak(word, accent, onError, onPlayed, true)
      }
      const handleEnded = () => {
        if (stopCurrent !== stopAudio) return
        stop()
        onPlayed?.()
      }
      const stopAudio = () => {
        audio.removeEventListener('error', handleError)
        audio.removeEventListener('ended', handleEnded)
        audio.pause()
      }
      audio.addEventListener('error', handleError)
      audio.addEventListener('ended', handleEnded)
      stopCurrent = stopAudio
      void audio.play().catch(handleError)
    } catch {
      stop()
      speak(word, accent, onError, onPlayed, true)
    }
  }

  return { play, stop }
}
