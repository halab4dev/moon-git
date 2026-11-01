<script setup lang="ts">
import { nextTick, ref, watch } from "vue";
import { createTag } from "../api/tag";
import { toAppError } from "../api/errors";
import { useDialogStore } from "../stores/dialogs";

// New Tag (step 37a): a name, and an optional message. With a message the
// tag is "annotated": it also records who made it and when (what releases
// usually use); without, it is a plain name for the commit.
const dialogs = useDialogStore();

const name = ref("");
const message = ref("");
const error = ref<string | null>(null);
const busy = ref(false);
const nameInput = ref<HTMLInputElement | null>(null);

watch(
  () => dialogs.tagRequest,
  async (request) => {
    if (request === null) {
      return;
    }
    name.value = "";
    message.value = "";
    error.value = null;
    await nextTick();
    nameInput.value?.focus();
  },
);

async function onSubmit() {
  const request = dialogs.tagRequest;
  if (request === null || busy.value) {
    return;
  }
  busy.value = true;
  error.value = null;
  try {
    await createTag(request.repoId, name.value, request.target, message.value.trim() || null);
    request.created();
    dialogs.closeTag();
  } catch (err) {
    error.value = toAppError(err).message;
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <div v-if="dialogs.tagRequest" class="backdrop" @mousedown.self="dialogs.closeTag()">
    <form class="dialog tag-dialog" @submit.prevent="onSubmit" @keydown.esc="dialogs.closeTag()">
      <h2>New Tag at {{ dialogs.tagRequest.targetLabel }}</h2>
      <input ref="nameInput" v-model="name" placeholder="Tag name, e.g. v1.0" spellcheck="false" />
      <textarea
        v-model="message"
        rows="4"
        placeholder="Message (optional). With a message, the tag also records who made it and when, as releases usually do."
        spellcheck="false"
        @keydown.meta.enter.prevent="onSubmit"
        @keydown.ctrl.enter.prevent="onSubmit"
      ></textarea>
      <p class="muted small">
        {{ message.trim() ? "Annotated tag (with message, author and date)." : "Lightweight tag (just a name)." }}
        Tags stay on this computer until you push them.
      </p>
      <p v-if="error" class="err">{{ error }}</p>
      <div class="buttons">
        <button type="button" @click="dialogs.closeTag()">Cancel</button>
        <button type="submit" class="primary" :disabled="busy || !name.trim()">Create</button>
      </div>
    </form>
  </div>
</template>

<style scoped>
.tag-dialog {
  width: 440px;
}

textarea {
  resize: vertical;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
}

.small {
  font-size: 12px;
}

.muted {
  color: var(--text-muted);
}
</style>
