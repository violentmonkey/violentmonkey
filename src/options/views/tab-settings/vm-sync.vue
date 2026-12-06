<template>
  <section class="mb-1c">
    <h3 v-text="i18n('labelSync')" :class="{ bright: store.isEmpty === 1 }" />
    <div class="flex flex-wrap center-items mr-2c">
      <div class="flex center-items">
        <span class="mr-1" v-text="i18n('labelSyncService')"></span>
        <select
          :value="rCurrentName"
          @change="onSyncChange"
          :disabled="!rCanUpdateConfig"
        >
          <option
            v-for="service in [SYNC_NONE, ...rSyncServices]"
            :key="service.name"
            v-text="service.displayName"
            :value="service.name"
          />
        </select>
      </div>
      <div v-if="rService" class="flex">
        <button
          v-text="rLabelAuthorize"
          v-if="rAuthType === 'oauth'"
          :disabled="!rCanAuthorize"
          @click="onAuthorize"
        />
        <button
          v-text="i18n('labelSyncRevoke')"
          v-if="rAuthType === 'oauth'"
          :disabled="!rCanRevoke"
          @click="onRevoke"
        />
      </div>
      <div v-if="rService" class="flex">
        <tooltip :content="i18n('labelSync')" class="stretch-self flex">
          <button
            :disabled="!rCanSync"
            @click="onSync(SYNC_MERGE)"
            class="flex center-items"
          >
            <IconSync />
          </button>
        </tooltip>
        <tooltip
          :content="i18n('buttonSyncPushOnce')"
          class="stretch-self flex"
        >
          <button @click="onSync(SYNC_PUSH)" :disabled="!rCanSync">
            <IconCloudUpload />
          </button>
        </tooltip>
        <tooltip
          :content="i18n('buttonSyncPullOnce')"
          class="stretch-self flex"
        >
          <button @click="onSync(SYNC_PULL)" :disabled="!rCanSync">
            <IconCloudDownload />
          </button>
        </tooltip>
      </div>
      <div v-if="rService" class="flex">
        <a
          href="https://vm.bananatree.dev"
          target="_blank"
          class="mr-1"
          v-text="i18n('linkManageRemoteFiles')"
        />
      </div>
    </div>
    <p v-if="rMessage">
      <span v-text="rMessage" :class="{ 'text-red': rError }" class="mr-1" />
      <span v-text="rError" />
    </p>
    <fieldset v-if="rService && rAuthType === PASSWORD" class="mt-1c">
      <label class="sync-server-url flex pre">
        <span v-text="i18n('labelSyncServerUrl')"></span>
        <input
          type="url"
          class="flex-1"
          v-model="rUserConfig[SERVER_URL]"
          :disabled="!rCanUpdateConfig"
        />
      </label>
      <div class="mr-2c">
        <label class="inline-block">
          <span v-text="i18n('labelSyncUsername')"></span>
          <input
            type="text"
            v-model="rUserConfig[USERNAME]"
            :disabled="!rCanUpdateConfig || rUserConfig[ANONYMOUS]"
          />
        </label>
        <label class="inline-block">
          <span v-text="i18n('labelSyncPassword')"></span>
          <input
            type="password"
            v-model="rUserConfig[PASSWORD]"
            :disabled="!rCanUpdateConfig || rUserConfig[ANONYMOUS]"
          />
        </label>
        <label class="inline-block">
          <input
            type="checkbox"
            v-model="rUserConfig[ANONYMOUS]"
            :disabled="!rCanUpdateConfig"
          />
          <span v-text="i18n('labelSyncAnonymous')"></span>
        </label>
      </div>
      <div>
        <button
          v-text="i18n('buttonSave')"
          @click.prevent="onSaveUserConfig"
          :disabled="!rCanUpdateConfig"
        />
      </div>
    </fieldset>
    <fieldset v-if="rService && rAuthType === S3_AUTH" class="mt-1c">
      <div class="mr-2c">
        <label class="inline-block">
          <span v-text="i18n('labelSyncS3Bucket')"></span>
          <input
            type="text"
            v-model="rUserConfig[BUCKET]"
            :disabled="!rCanUpdateConfig"
          />
        </label>
        <label class="inline-block">
          <span v-text="i18n('labelSyncS3Region')"></span>
          <input
            type="text"
            v-model="rUserConfig[REGION]"
            :disabled="!rCanUpdateConfig"
          />
        </label>
      </div>
      <label
        v-for="{ key, label, type, placeholder } in S3_FIELDS"
        :key="key"
        class="sync-server-url flex pre"
      >
        <span v-text="label"></span>
        <input
          :type="type"
          class="flex-1"
          v-model="rUserConfig[key]"
          :disabled="!rCanUpdateConfig"
          :placeholder="placeholder"
        />
      </label>
      <div>
        <button
          v-text="i18n('buttonSave')"
          @click.prevent="onSaveUserConfig"
          :disabled="!rCanUpdateConfig"
        />
      </div>
    </fieldset>
    <fieldset v-if="rService && rAuthType === GIT_AUTH" class="mt-1c">
      <label class="sync-server-url flex pre">
        <span v-text="i18n('labelSyncGitRepoUrl')"></span>
        <input
          type="text"
          class="flex-1"
          v-model="rUserConfig[REPO_URL]"
          :disabled="!rCanUpdateConfig"
          placeholder="https://github.com/owner/repo"
          :class="{ 'has-error': rUrlInvalid && (rShowErrors || rUserConfig[REPO_URL]?.trim()) }"
          @input="onRepoUrlInput"
        />
      </label>
      <label class="sync-server-url flex pre">
        <span v-text="i18n('labelSyncGitBranch')"></span>
        <input
          type="text"
          class="flex-1"
          v-model="rUserConfig[BRANCH]"
          :disabled="!rCanUpdateConfig"
          placeholder="main"
        />
      </label>
      <label class="sync-server-url flex pre" :title="i18n('titleSyncGitToken')">
        <span v-text="i18n('labelSyncGitToken')"></span>
        <input
          type="password"
          class="flex-1"
          v-model="rUserConfig[PASSWORD]"
          :disabled="!rCanUpdateConfig"
          :class="{ 'has-error': rErrors.token }"
        />
      </label>
      <details class="mt-1c" :open="rAdvancedOpen" @toggle="rAdvancedOpen = $event.target.open">
        <summary v-text="i18n('labelSyncGitAdvanced')"></summary>
        <p class="text-sm" v-text="i18n('descSyncGitAdvanced')"></p>
        <button
          type="button"
          class="mb-1c"
          v-text="i18n('buttonSyncGitResetAdvanced')"
          :disabled="!rCanUpdateConfig || !rDefaults"
          @click="onResetGitAdvanced"
        />
        <label class="sync-server-url flex pre">
          <span v-text="i18n('labelSyncGitApiBase')"></span>
          <input
            type="url"
            class="flex-1"
            v-model="rUserConfig[API_BASE]"
            :disabled="!rCanUpdateConfig"
            :placeholder="rApiBasePlaceholder"
            :class="{ 'has-error': rErrors.apiBase }"
          />
        </label>
        <label class="inline-block" :title="i18n('titleSyncGitCreateMethod')">
          <span v-text="i18n('labelSyncGitCreateMethod')"></span>
          <select
            v-model="rUserConfig[CREATE_METHOD]"
            :disabled="!rCanUpdateConfig"
          >
            <option value="" v-text="i18n('labelSyncGitDefault')"></option>
            <option value="put">PUT - GitHub / GHES</option>
            <option value="post">POST - Gitea / Forgejo</option>
          </select>
        </label>
        <label class="sync-server-url flex pre" :title="i18n('titleSyncGitPathPrefix')">
          <span v-text="i18n('labelSyncGitPathPrefix')"></span>
          <input
            type="text"
            class="flex-1"
            v-model="rUserConfig[PATH_PREFIX]"
            :disabled="!rCanUpdateConfig"
          />
        </label>
      </details>
      <p class="text-sm" v-text="i18n('descSyncGitRepoPreexisting')"></p>
      <div>
        <button
          v-text="i18n('buttonSave')"
          @click.prevent="onSaveGitConfig"
          :disabled="!rCanUpdateConfig || rUrlInvalid"
        />
      </div>
    </fieldset>
    <div class="flex mr-2c">
      <setting-check
        name="syncAutomatically"
        :label="i18n('labelSyncAutomatically')"
      />
      <setting-check
        name="syncScriptStatus"
        :label="i18n('labelSyncScriptStatus')"
      />
    </div>
  </section>
</template>

<script setup>
import IconCloudUpload from '~icons/mdi/cloud-upload';
import IconCloudDownload from '~icons/mdi/cloud-download';
import IconSync from '~icons/mdi/sync';
import { i18n, sendCmdDirectly } from '@/common';
import {
  ACCESS_KEY_ID,
  ANONYMOUS,
  API_BASE,
  BRANCH,
  BUCKET,
  CREATE_METHOD,
  GIT_AUTH,
  PASSWORD,
  PATH_PREFIX,
  REGION,
  REPO_URL,
  S3_AUTH,
  S3_ENDPOINT,
  S3_PREFIX,
  SECRET_ACCESS_KEY,
  SERVER_URL,
  SYNC_MERGE,
  SYNC_PULL,
  SYNC_PUSH,
  USER_CONFIG,
  USERNAME,
} from '@/common/consts-sync';
import {
  GIT_PROVIDER_OTHER,
  GIT_PROVIDERS,
  isDefaultApiBase,
  parseRepoUrl,
} from '@/common/git-sync';
import hookSetting from '@/common/hook-setting';
import options from '@/common/options';
import { computed, ref, watchEffect } from 'vue';
import Tooltip from '@/common/ui/tooltip';
import SettingCheck from '@/common/ui/setting-check';
import { store } from '../../utils';
import {
  SYNC_AUTHORIZED,
  SYNC_AUTHORIZING,
  SYNC_ERROR,
  SYNC_ERROR_AUTH,
  SYNC_ERROR_INIT,
  SYNC_ERROR_REPO_NOT_FOUND,
  SYNC_IN_PROGRESS,
  SYNC_INITIALIZING,
  SYNC_UNAUTHORIZED,
} from '@/background/sync/state-machine';

const SYNC_CURRENT = 'sync.current';
const S3_FIELDS = [
  { key: ACCESS_KEY_ID, label: i18n('labelSyncS3AccessKeyId'), type: 'text' },
  {
    key: SECRET_ACCESS_KEY,
    label: i18n('labelSyncS3SecretAccessKey'),
    type: 'password',
  },
  {
    key: S3_ENDPOINT,
    label: i18n('labelSyncS3Endpoint'),
    type: 'url',
    placeholder: 'https://s3.example.com',
  },
  { key: S3_PREFIX, label: i18n('labelSyncS3Prefix'), type: 'text' },
];
const SYNC_NONE = {
  displayName: i18n('labelSyncDisabled'),
  name: '',
  properties: {},
};

//#region refs
const rAuthType = ref();
const rCanAuthorize = ref();
const rCanRevoke = ref();
const rCanSync = ref();
const rCanUpdateConfig = ref();
const rCurrentName = ref('');
const rError = ref();
const rLabelAuthorize = ref();
const rMessage = ref();
const rService = ref();
const rSyncServices = ref();
const rUserConfig = ref();
const rAdvancedOpen = ref(false);
const rShowErrors = ref(false);
const rRepo = computed(() => {
  const uc = rUserConfig.value || {};
  return parseRepoUrl(uc[REPO_URL], uc[API_BASE]);
});
// Saving an unparseable URL would leave sync without a repository.
const rUrlInvalid = computed(() => !rRepo.value);
const rErrors = computed(() => {
  if (!rShowErrors.value) return {};
  const uc = rUserConfig.value || {};
  return {
    token: !uc[PASSWORD]?.trim(),
    apiBase:
      rRepo.value?.provider === GIT_PROVIDER_OTHER && !uc[API_BASE]?.trim(),
  };
});
let lastServiceName;
// Provider of the repository URL as last seen, to detect a change of provider.
let lastProvider;
const rDefaults = computed(() => GIT_PROVIDERS[rRepo.value?.provider]);
const rApiBasePlaceholder = computed(() => {
  const host = rRepo.value?.host;
  return rDefaults.value?.apiBase || (host ? `https://${host}/api/v1` : '');
});
//#endregion
hookSetting(SYNC_CURRENT, (value) => {
  rCurrentName.value = value || '';
});
watchEffect(() => {
  const services = store.sync || [];
  const curName = rCurrentName.value || '';
  const srv = curName && services.find((item) => item.name === curName);
  // Also update refs for None
  setRefs(srv);
  rService.value = srv;
  rSyncServices.value = services;
});

function onSaveUserConfig() {
  sendCmdDirectly('SyncSetConfig', rUserConfig.value);
}
function onRepoUrlInput(e) {
  const uc = rUserConfig.value;
  const provider = parseRepoUrl(e.target.value, uc[API_BASE])?.provider;
  if (!provider) return;
  if (GIT_PROVIDERS[provider] && lastProvider && provider !== lastProvider) {
    // Overrides chosen for the previous provider would break the new one.
    uc[CREATE_METHOD] = '';
    if (isDefaultApiBase(uc[API_BASE])) uc[API_BASE] = '';
  }
  if (provider === GIT_PROVIDER_OTHER) rAdvancedOpen.value = true;
  lastProvider = provider;
}
function onSaveGitConfig() {
  rShowErrors.value = true;
  sendCmdDirectly('SyncSetConfig', { ...rUserConfig.value });
}
function onResetGitAdvanced() {
  rUserConfig.value[API_BASE] = '';
  rUserConfig.value[CREATE_METHOD] = '';
}
function onSyncChange(e) {
  const { value } = e.target;
  options.set(SYNC_CURRENT, value);
}
function onAuthorize() {
  sendCmdDirectly('SyncAuthorize');
}
function onRevoke() {
  sendCmdDirectly('SyncRevoke');
}
function onSync(mode) {
  sendCmdDirectly('SyncStart', mode);
}
function setRefs(srv) {
  const status = srv?.state?.status;
  const hasAuth = srv?.hasAuth;
  rCanAuthorize.value = [
    SYNC_UNAUTHORIZED,
    SYNC_ERROR,
    SYNC_ERROR_INIT,
    SYNC_ERROR_AUTH,
  ].includes(status);
  rCanRevoke.value =
    hasAuth &&
    [SYNC_AUTHORIZED, SYNC_ERROR, SYNC_ERROR_INIT, SYNC_ERROR_AUTH].includes(
      status,
    );
  rCanSync.value = [
    SYNC_AUTHORIZED,
    SYNC_ERROR,
    SYNC_ERROR_INIT,
    SYNC_ERROR_REPO_NOT_FOUND,
  ].includes(status);
  rCanUpdateConfig.value = status !== SYNC_IN_PROGRESS;
  rAuthType.value = srv?.properties?.authType;
  rLabelAuthorize.value =
    status === SYNC_AUTHORIZING
      ? i18n('labelSyncAuthorizing')
      : i18n('labelSyncAuthorize');
  rUserConfig.value = srv?.[USER_CONFIG] || {};
  if (srv?.name !== lastServiceName) {
    lastServiceName = srv?.name;
    const uc = rUserConfig.value;
    rAdvancedOpen.value = rRepo.value?.provider === GIT_PROVIDER_OTHER;
    rShowErrors.value = !!(uc[REPO_URL] || uc[PASSWORD]);
  }
  lastProvider = rRepo.value?.provider;
  // set message and error
  let res, err;
  if (srv) {
    if (status === SYNC_INITIALIZING) res = i18n('msgSyncInit');
    else if (status === SYNC_UNAUTHORIZED) res = i18n('msgSyncNoAuthYet');
    else if (status === SYNC_ERROR_INIT) err = i18n('msgSyncInitError');
    else if (status === SYNC_ERROR_REPO_NOT_FOUND)
      err = i18n('msgSyncRepoNotFound');
    else if (status === SYNC_ERROR_AUTH) err = i18n('msgSyncInitError');
    else if (status === SYNC_ERROR) err = i18n('msgSyncError');
    else if (status === SYNC_IN_PROGRESS) {
      res = srv.progress;
      res =
        i18n('msgSyncing') +
        (res?.total ? ` (${res.finished}/${res.total})` : '');
    } else if ((res = srv.lastSync)) {
      res = i18n('lastSync', new Date(res).toLocaleString());
    }
  }
  rMessage.value = res || err || '';
  rError.value = (err && srv?.error) || '';
}
</script>
