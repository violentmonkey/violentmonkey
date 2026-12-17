<template>
  <a :href="DATE_HELP_URL" target="_blank" v-tooltip.left="DATE_HELP" style="vertical-align: middle">
    <icon name="info"/>
  </a>
</template>

<script>
import { i18n } from '@/common';
import { DATE_FMT } from '@/common/date';
const DATE_HELP = i18n('msgDateFormatInfo', Object.keys(DATE_FMT).join(', '));
const DATE_HELP_URL = 'https://momentjs.com/docs/#/displaying/format/';
</script>

<script setup>
import { vTooltip } from '@/common/ui/tooltip';
import Icon from '@/common/ui/icon';
</script>
