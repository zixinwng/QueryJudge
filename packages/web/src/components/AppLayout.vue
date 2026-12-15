<script setup lang="ts">
import { Key, Plus, User } from "@element-plus/icons-vue";
import { computed, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";

import { useDemoStatus } from "../composables/useDemoStatus";
import { useAuthStore } from "../stores/auth";
import { useCurrentProjectStore } from "../stores/currentProject";
import { AppShell, type NavItem, type NavSection as SharedNavSection } from "../ui-kit";
import { buildNavSections } from "../utils/nav";
import { pageViewKey } from "../utils/pageViewKey";
import BrandLockup from "./BrandLockup.vue";
import ThemeToggle from "./ThemeToggle.vue";

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const currentProject = useCurrentProjectStore();
const { demo: isDemoInstance } = useDemoStatus();

const shellRef = ref<InstanceType<typeof AppShell> | null>(null);

const roles = computed(() => auth.user?.roles ?? []);
const canManage = computed(() =>
  roles.value.some((role) => ["tenant_admin", "project_manager"].includes(role)),
);
const navSections = computed<SharedNavSection[]>(() =>
  buildNavSections(roles.value, currentProject.currentId).map((section) => ({
    id: section.key,
    label: t(section.labelKey),
    items: section.items.map((item) => ({
      id: item.key,
      label: t(item.labelKey),
      to: item.path,
    })),
  })),
);
const userInitial = computed(() => auth.user?.name?.trim().charAt(0).toUpperCase() ?? "");

// The shared shell owns the scrolling main column, so reset it here when the
// route changes instead of reaching into page state.
watch(() => route.fullPath, () => {
  const root = shellRef.value?.$el as HTMLElement | undefined;
  root?.querySelector<HTMLElement>(".sl-main")?.scrollTo({ top: 0 });
});

onMounted(() => {
  // Routes without a project id (members, settings) never trigger the
  // router's project guard, so the layout makes sure the list is loaded.
  void currentProject.ensureLoaded();
});

async function onSelectProject(id: string): Promise<void> {
  currentProject.setCurrent(id);
  if (route.params.roundId) {
    // A round belongs to the old project; land on the new project's list.
    await router.push(`/projects/${id}/rounds`);
    return;
  }
  if (route.params.id) {
    await router.replace({ params: { ...route.params, id }, query: route.query });
    return;
  }
  await router.push(`/projects/${id}`);
}

function onCreateEvaluation(): void {
  if (!currentProject.currentId) return;
  void router.push(`/projects/${currentProject.currentId}/rounds?create=1`);
}

async function onLogout(): Promise<void> {
  await auth.logout().catch(() => undefined);
  currentProject.reset();
  await router.replace("/login");
}

function onUserCommand(command: string): void {
  if (command === "tokens") {
    void router.push("/settings/tokens");
    return;
  }
  if (command === "logout") {
    void onLogout();
  }
}

/** The dashboard lives at `/projects/:id` and must match exactly; otherwise it
 * would stay highlighted on every project-scoped child route. */
function isItemActive(item: NavItem): boolean {
  if (item.id === "dashboard") return route.path === item.to;
  return route.path === item.to || route.path.startsWith(`${item.to}/`);
}
</script>

<template>
  <AppShell
    ref="shellRef"
    :nav-sections="navSections"
    :active-path="route.path"
    :is-item-active="isItemActive"
    content-width="full"
    :demo-mode="isDemoInstance"
    :demo-title="t('layout.demoTitle')"
    :demo-body="t('layout.demoBanner')"
    :demo-exit-label="t('layout.demoBack')"
    :menu-aria-label="t('layout.openNav')"
    :close-menu-aria-label="t('layout.closeNav')"
    @navigate="(to) => router.push(to)"
    @demo-exit="router.push('/')"
  >
    <template #brand>
      <div class="app-brand"><BrandLockup :width="102" :height="16" /></div>
    </template>

    <template #header-center>
      <div class="header-project">
        <el-select
          v-if="currentProject.projects.length > 0"
          :model-value="currentProject.currentId"
          class="project-switcher"
          :aria-label="t('layout.projectSwitcher')"
          @change="onSelectProject"
        >
          <el-option
            v-for="project in currentProject.projects"
            :key="project.id"
            :label="project.name"
            :value="project.id"
          />
        </el-select>
        <span v-else class="no-project">{{ t("layout.noProject") }}</span>
      </div>
    </template>

    <template #header-actions>
      <el-button
        v-if="canManage && currentProject.currentId"
        type="primary"
        class="header-create-button"
        :aria-label="t('layout.newEvaluation')"
        @click="onCreateEvaluation"
      >
        <el-icon class="header-create-icon"><Plus /></el-icon>
        <span class="header-create-label">{{ t("layout.newEvaluation") }}</span>
      </el-button>
      <ThemeToggle />
      <el-tooltip :content="t('apiTokens.headerTooltip')" placement="bottom">
        <el-button
          class="header-token-button"
          link
          :aria-label="t('apiTokens.headerTooltip')"
          @click="router.push('/settings/tokens')"
        >
          <el-icon :size="18"><Key /></el-icon>
        </el-button>
      </el-tooltip>
    </template>

    <template #header-user>
      <div class="header-user">
        <div class="app-user">
          <div class="app-user-name">{{ auth.user?.name }}</div>
          <div class="app-user-email">{{ auth.user?.email }}</div>
        </div>
        <el-dropdown
          class="header-user-menu"
          trigger="click"
          @command="onUserCommand"
        >
          <button
            class="user-menu"
            type="button"
            :aria-label="auth.user?.name ?? t('layout.userMenu')"
          >
            <span v-if="userInitial" class="user-menu__initial" aria-hidden="true">{{ userInitial }}</span>
            <el-icon v-else :size="18"><User /></el-icon>
          </button>
          <template #dropdown>
            <el-dropdown-menu class="user-menu__list">
              <el-dropdown-item class="user-menu__identity" disabled>
                <span class="user-menu__name">{{ auth.user?.name }}</span>
                <span class="user-menu__email">{{ auth.user?.email }}</span>
              </el-dropdown-item>
              <el-dropdown-item command="tokens">{{ t("layout.navTokens") }}</el-dropdown-item>
              <el-dropdown-item command="logout" divided>{{ t("layout.logout") }}</el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
        <el-button class="logout-button" @click="onLogout">{{ t("layout.logout") }}</el-button>
      </div>
    </template>

    <template #drawer-footer>
      <div class="nav-drawer-foot">
        <div class="app-user nav-drawer-user">
          <div class="app-user-name">{{ auth.user?.name }}</div>
          <div class="app-user-email">{{ auth.user?.email }}</div>
        </div>
        <el-button class="nav-drawer-logout" @click="onLogout">{{ t("layout.logout") }}</el-button>
      </div>
    </template>

    <router-view :key="pageViewKey(route.params)" />
  </AppShell>
</template>

<style scoped>
.app-brand {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 17px;
  font-weight: 700;
  letter-spacing: -0.01em;
  color: var(--text);
}
.header-project {
  flex: 1;
  display: flex;
  align-items: center;
  min-width: 0;
}
.project-switcher {
  width: 280px;
}
.no-project {
  font-size: 13px;
  color: var(--text-faint);
}
.header-create-icon {
  display: none;
}
/* Element Plus still adds 6px before the label when the icon slot exists,
   even while that icon is display:none. The label is only visible without
   the icon, so drop the icon-adjacent margin at every width. */
.header-create-button .header-create-label {
  margin-left: 0;
}
.header-user-menu {
  display: none;
}
.header-user {
  display: flex;
  align-items: center;
  gap: 12px;
}
/* 40px hit areas at every width; the icon glyphs keep their own sizes. */
.header-token-button {
  width: var(--tap-primary);
  height: var(--tap-primary);
  padding: 0;
  border: 1px solid var(--line);
  border-radius: var(--radius-sm);
  color: var(--text-muted);
}
.header-token-button:hover {
  background: var(--surface-hover);
  border-color: var(--line-strong);
  color: var(--text);
}
.sl-shell :deep(.theme-toggle) {
  width: var(--tap-primary);
  height: var(--tap-primary);
}
.user-menu {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--tap-primary);
  height: var(--tap-primary);
  padding: 0;
  border: 1px solid var(--line);
  border-radius: var(--radius-sm);
  background: var(--surface-raised);
  color: var(--text);
  cursor: pointer;
}
.user-menu:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
.user-menu__initial {
  font-size: 14px;
  font-weight: 600;
  line-height: 1;
}
.user-menu__identity {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  line-height: 1.4;
}
.user-menu__name {
  font-size: 14px;
  font-weight: 500;
}
.user-menu__email {
  font-size: 12px;
  color: var(--text-faint);
}
.app-user {
  text-align: right;
}
.app-user-name {
  font-size: 14px;
  font-weight: 500;
}
.app-user-email {
  font-size: 12px;
  color: var(--text-faint);
}
.nav-drawer-foot {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}
.nav-drawer-user {
  text-align: left;
}

/* Ladder: <1280 compact sidebar, no email ------------------------------ */
@media (max-width: 1279px) {
  .project-switcher {
    width: 100%;
    max-width: 240px;
  }
  /* Header identity only — the drawer footer keeps its own identity block. */
  .header-user .app-user-email {
    display: none;
  }
}

/* Ladder: <960 drawer navigation, avatar menu -------------------------- */
@media (max-width: 959px) {
  .header-project {
    min-width: 120px;
  }
  .project-switcher {
    width: 100%;
    max-width: none;
  }
  .header-user-menu {
    display: inline-flex;
  }
  /* Header identity only: the drawer still renders .nav-drawer-user. */
  .header-user .app-user,
  .header-token-button,
  .logout-button {
    display: none;
  }
  .header-create-label {
    display: none;
  }
  .header-create-icon {
    display: inline-flex;
  }
  .header-create-button {
    width: var(--tap-primary);
    height: var(--tap-primary);
    padding: 0;
  }
}

/* Ladder: <640 phone header --------------------------------------------- */
@media (max-width: 639px) {
  .header-project {
    width: 100%;
  }
  .project-switcher {
    width: 100%;
    max-width: none;
  }
  /* Phone row order: theme · new (icon) · avatar menu. */
  .header-create-button {
    order: 1;
  }
  .header-user-menu {
    order: 2;
  }
}
</style>
