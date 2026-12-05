import { ref } from 'vue'

/**
 * Whether the assistant's panel is open, shared by everything that opens it.
 *
 * The panel (AssistPanel) owned this as a local ref, so only its own
 * floating button could open it. On a phone the button became a tab in the
 * bottom bar (MobileTabBar), which lives elsewhere in the shell: both now
 * read and change this one state.
 */
const open = ref(false)

function openAssistant() { open.value = true }
function closeAssistant() { open.value = false }
function toggleAssistant() { open.value = !open.value }

export function useAssistantOpen() {
  return { open, openAssistant, closeAssistant, toggleAssistant }
}
