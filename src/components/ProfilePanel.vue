<script setup>
import { ref, watch, computed } from 'vue'
import ContractsPanel from './ContractsPanel.vue'
import CohesionGrantsPanel from './CohesionGrantsPanel.vue'
import AuthorityTwinContracts from './AuthorityTwinContracts.vue'
import AuthorityTwinFacts from './AuthorityTwinFacts.vue'
import AuthorityTwinSummary from './AuthorityTwinSummary.vue'
import PocketButton from './PocketButton.vue'
import WikidataPanel from './WikidataPanel.vue'
import { fmtMoney, fmtPrice } from '../utils/format.js'
import { withLang } from '../api/_lang.js'

const props = defineProps({
  symbol: { type: String, required: true },
  data: { type: Object, default: null },
  gmrId: { type: String, default: null },
  companyName: { type: String, default: null },
  // 'authority' | 'company' | null. An authority is not looked up as a
  // company: the company record only feeds the cohesion grants, which
  // only companies have.
  entityKind: { type: String, default: null },
  // On an entity's page (EntityProfileView) the page shows the name, and
  // contracts and grants have sections of their own.
  showHeader: { type: Boolean, default: true },
  showActivity: { type: Boolean, default: true },
})

const pocketConfig = computed(() => ({ entityId: props.gmrId || props.symbol }))
const pocketName = computed(() => `${props.companyName || props.symbol} — Profile`)
const rootRef = ref(null)
const captureTarget = () => rootRef.value

const profile = ref(null)
const profileState = ref('loading')
const groupExpanded = ref(false)

/** The Ownership section of the company's page: owners, the whole board,
 *  group, declarations. */
const ownershipHref = computed(() => `/company/${encodeURIComponent(props.gmrId || props.symbol)}#ownership`)

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// /api/companies/<id> answers 200 with a null name for an authority id —
// the skeleton-200 trap — so a real company_name is what distinguishes
// the two. Same test TickerFinancials uses to route UUIDs. Cohesion
// grants are keyed on a company gmr_id, so they only render here.
const isCompany = computed(() => Boolean(profile.value?.company_name))

// The Wikidata item the consolidator linked this entity to. A company's
// comes with its own profile; an authority's rides in on `data`, from the
// one /authorities/<id> request the page already makes.
const wikidataQid = computed(() => profile.value?.wikidata_qid || props.data?.wikidata_qid || null)

// An authority that is one body with company records (fontem/gitops#765):
// what it did as a company rides in on `data`, from /authorities/<id>.
const asCompany = computed(() => (props.entityKind === 'authority' && props.data?.as_company) || null)
const boughtCount = computed(() => props.data?.contract_count || 0)
// Whose cohesion grants to list: the company's own, or an authority's
// company twin's (the grants endpoint reads the whole identity class).
const cohesionId = computed(() => {
  if (isCompany.value) return props.gmrId || props.symbol
  return asCompany.value?.gmr_id || null
})

async function loadProfile(id) {
  if (!id || props.entityKind === 'authority') {
    profileState.value = 'none'
    return
  }
  // Already fetched by the page to resolve the entity (TickerFinancials):
  // the same /api/companies/<id> answer, so it is used, not asked again.
  const given = props.data?.profile
  if (given?.company_name && given.gmr_id === id) {
    profile.value = given
    profileState.value = 'done'
    return
  }
  profileState.value = 'loading'
  try {
    const res = await fetch(withLang(`/api/companies/${encodeURIComponent(id)}`))
    if (!res.ok) {
      profileState.value = 'none'
      return
    }
    profile.value = await res.json()
    profileState.value = 'done'
  } catch {
    profileState.value = 'none'
  }
}

watch(() => props.gmrId, (id) => { if (id) loadProfile(id) }, { immediate: true })
// Also try with symbol if it's a UUID
watch(() => props.symbol, (sym) => {
  if (!props.gmrId && UUID_RE.test(sym)) loadProfile(sym)
}, { immediate: true })
</script>

<template>
  <div ref="rootRef" class="profile-panel" data-testid="profile-panel">
    <!-- Company info card -->
    <div v-if="showHeader" class="pp-header">
      <div class="pp-header-top">
        <h2 class="pp-name">{{ companyName || profile?.company_name || symbol }}</h2>
        <PocketButton
          widget-type="entity_profile"
          :config="pocketConfig"
          :default-name="pocketName"
          :capture-target="captureTarget"
        />
      </div>
      <div class="pp-meta">
        <span v-if="data?.data_source" class="pp-tag">{{ data.data_source.toUpperCase() }}</span>
        <span v-if="profile?.country" class="pp-tag">{{ profile.country }}</span>
        <span v-if="data?.ticker && !UUID_RE.test(data.ticker)" class="pp-tag pp-tag--accent">{{ data.ticker }}</span>
      </div>
    </div>

    <AuthorityTwinSummary
      v-if="asCompany"
      :authority-id="gmrId || symbol"
      :as-company="asCompany"
      :bought-count="boughtCount"
    />

    <!-- Financial snapshot (if available from parent data) -->
    <div v-if="data?.ratios_summary" class="pp-section">
      <h3>{{ $t('profile.financial_overview') }}</h3>
      <div class="pp-stats">
        <div v-if="data.market_snapshot?.current_price" class="pp-stat">
          <span class="pp-stat__num">{{ fmtPrice(data.market_snapshot.current_price, data.market_snapshot.currency || null) }}</span>
          <span class="pp-stat__label">{{ $t('profile.current_price') }}</span>
        </div>
        <div v-if="data.market_snapshot?.market_cap" class="pp-stat">
          <span class="pp-stat__num">{{ fmtMoney(data.market_snapshot.market_cap, data.currency || null) }}</span>
          <span class="pp-stat__label">{{ $t('profile.market_cap') }}</span>
        </div>
        <div v-if="data.ratios_summary?.avg_roe" class="pp-stat">
          <span class="pp-stat__num">{{ data.ratios_summary.avg_roe.toFixed(1) }}%</span>
          <span class="pp-stat__label">{{ $t('profile.avg_roe') }}</span>
        </div>
        <div v-if="data.ratios_summary?.avg_npm" class="pp-stat">
          <span class="pp-stat__num">{{ data.ratios_summary.avg_npm.toFixed(1) }}%</span>
          <span class="pp-stat__label">{{ $t('profile.avg_net_margin') }}</span>
        </div>
      </div>
    </div>

    <WikidataPanel v-if="wikidataQid" :qid="wikidataQid" />

    <!-- Corporate Group -->
    <div v-if="profile?.group" class="pp-section">
      <h3>{{ $t('profile.corporate_group') }}</h3>
      <p class="pp-group-header">{{ $t('profile.part_of') }}<strong>{{ profile.group.root_name }}</strong>
        ({{ profile.group.entity_count }} {{ $t('profile_panel.entities') }})
      </p>
      <div class="pp-group-tree">
        <div
          v-for="m in (groupExpanded ? profile.group.members : profile.group.members.slice(0, 10))"
          :key="m.gmr_id"
          class="pp-group-member"
          :class="{ 'pp-group-member--current': m.gmr_id === gmrId }"
        >
          <router-link :to="`/company/${m.gmr_id}`" class="pp-group-link">
            {{ m.name }}
          </router-link>
          <span class="pp-group-country">{{ m.country }}</span>
          <span v-if="m.contracts > 0" class="pp-group-contracts">{{ m.contracts }} {{ $t('profile_panel.contracts') }}</span>
        </div>
        <button
          v-if="!groupExpanded && profile.group.members.length > 10"
          class="pp-group-expand"
          @click="groupExpanded = true"
        >
          {{ $t('profile_panel.show_all') }} {{ profile.group.members.length }} {{ $t('profile_panel.entities') }}
        </button>
      </div>
      <router-link :to="ownershipHref" class="pp-see-ownership" data-testid="profile-see-ownership-group">
        {{ $t('company_ownership.see_ownership') }}
      </router-link>
    </div>

    <!-- Directors (from Neo4j Person nodes) -->
    <div v-if="profile?.directors?.length" class="pp-section">
      <h3>{{ $t('profile.directors_amp_officers') }}</h3>
      <div class="pp-directors">
        <div v-for="d in profile.directors" :key="d.person_id" class="pp-director">
          <router-link
            v-if="d.person_id"
            class="pp-director__name"
            :to="`/person/${encodeURIComponent(d.person_id)}`"
            translate="no"
          >{{ d.name }}</router-link>
          <span v-else class="pp-director__name" translate="no">{{ d.name }}</span>
          <span class="pp-director__role">{{ d.role }}</span>
          <span v-if="d.current === false" class="pp-director__former">{{ $t('profile_panel.former') }}</span>
        </div>
      </div>
      <router-link :to="ownershipHref" class="pp-see-ownership" data-testid="profile-see-ownership-directors">
        {{ $t('company_ownership.see_ownership') }}
      </router-link>
    </div>

    <!-- An authority's company side: Recovery Fund, ownership, listings.
         Short facts, so above the long contract tables, where a company's
         group and directors sit. -->
    <AuthorityTwinFacts v-if="asCompany" :as-company="asCompany" />

    <!-- Procurement data (shown unless the page has its own section) -->
    <div v-if="showActivity" class="pp-section">
      <h3>{{ $t('app.eu_public_procurement') }}</h3>
      <div v-if="profile && profile.contract_count > 0" class="pp-procurement-summary">
        <span class="pp-stat__num">{{ profile.contract_count.toLocaleString() }} {{ $t('profile_panel.contracts') }}</span>
        <span> &middot; </span>
        <span class="pp-stat__num">{{ fmtMoney(profile.total_contract_value_eur) }}</span>
      </div>
      <AuthorityTwinContracts
        v-if="asCompany"
        :authority-id="gmrId || symbol"
        :as-company="asCompany"
        :bought-count="boughtCount"
      />
      <ContractsPanel v-else :symbol="gmrId || symbol" :entity-kind="entityKind" />
    </div>

    <!-- EU-funded projects. Carried over from the old standalone company
         page: it was the one thing that page showed and this one did
         not, so folding search into here would otherwise have quietly
         dropped cohesion money from every entity view. Keyed on a company
         gmr_id: a company's own, or an authority's company twin's. -->
    <div v-if="showActivity && cohesionId" class="pp-section">
      <CohesionGrantsPanel :gmr-id="cohesionId" />
    </div>
  </div>
</template>

<style scoped>
.profile-panel { padding: 0.5rem 0; }

.pp-header { margin-bottom: 1.25rem; }
.pp-header-top { display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; }
.pp-name { font-size: 1.1rem; font-weight: 700; margin: 0; }
.pp-meta { display: flex; gap: 0.4rem; margin-top: 0.4rem; flex-wrap: wrap; }
.pp-tag {
  font-size: 0.7rem; padding: 0.1rem 0.4rem;
  background: var(--surface, #f6f8fa);
  border: 1px solid var(--border);
  border-radius: 3px; color: var(--muted);
  font-weight: 600; text-transform: uppercase;
}
.pp-tag--accent { color: var(--accent); border-color: var(--accent); }

.pp-section { margin-bottom: 1.5rem; }
.pp-section h3 {
  font-size: 0.8rem; font-weight: 700; text-transform: uppercase;
  letter-spacing: 0.04em; color: var(--muted);
  margin-bottom: 0.6rem; padding-bottom: 0.3rem;
  border-bottom: 1px solid var(--border);
}

.pp-stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
  gap: 0.6rem; margin-bottom: 1rem;
}
.pp-stat {
  display: flex; flex-direction: column;
  padding: 0.5rem 0.7rem;
  background: var(--surface, #f6f8fa);
  border: 1px solid var(--border);
  border-radius: var(--radius);
}
.pp-stat__num { font-size: 1rem; font-weight: 700; color: var(--accent); }
.pp-stat__label { font-size: 0.7rem; color: var(--muted); }

.pp-procurement-summary {
  font-size: 0.9rem; margin-bottom: 0.75rem; color: var(--text);
}

.pp-group-header { font-size: 0.9rem; margin-bottom: 0.6rem; }
.pp-group-tree { display: flex; flex-direction: column; gap: 0.2rem; }
.pp-group-member {
  display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap;
  padding: 0.3rem 0.5rem; border-radius: 4px; font-size: 0.85rem;
}
.pp-group-member--current { background: var(--surface, #f6f8fa); font-weight: 600; }
.pp-group-link { color: var(--accent); text-decoration: none; }
.pp-group-link:hover { text-decoration: underline; }
.pp-group-country { font-size: 0.75rem; color: var(--muted); }
.pp-group-contracts { font-size: 0.75rem; color: var(--muted); }
.pp-group-expand {
  margin-top: 0.4rem; padding: 0.3rem 0.8rem; font-size: 0.8rem;
  background: none; border: 1px solid var(--border); border-radius: 4px;
  color: var(--accent); cursor: pointer; align-self: flex-start;
}

.pp-see-ownership { display: inline-block; margin-top: 0.5rem; font-size: 0.8rem; color: var(--accent); }

.pp-directors { display: flex; flex-direction: column; gap: 0.3rem; }
.pp-director {
  display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap;
  padding: 0.35rem 0; border-bottom: 1px solid var(--border);
  font-size: 0.85rem;
}
.pp-director:last-child { border-bottom: none; }
.pp-director__name { font-weight: 600; }
.pp-director__role { color: var(--muted); font-size: 0.8rem; }
.pp-director__former { color: var(--muted); font-size: 0.75rem; font-style: italic; }
</style>
