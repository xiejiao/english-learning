<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, watch } from 'vue'
import AppIcon from '../../shared/components/AppIcon.vue'
import { homeItem, homeItems, homeItemTypes, houseSlotId, houseUpgrades, type HomeItem } from '../../services/home/catalog'
import { petNameLimit, starterPet, validPetName } from '../../services/home/pet'
import { guideMessages, homeDialogues, homeSceneForTextbook } from '../../services/home/scene'
import { buyHomeItem, readHome, refundHomeItem, saveHomePet, setHomeDecoration, upgradeHome, watchHome } from '../../storage/repositories/home'
import CoinLedger from './CoinLedger.vue'
import GameDialog from './GameDialog.vue'
import GameItemPager from './GameItemPager.vue'
import GameItemSlot from './GameItemSlot.vue'
import HomeSprite from './HomeSprite.vue'
import WorldScene from './WorldScene.vue'

const props = defineProps<{ studentId: string; textbookId?: string; taskStarted: boolean; goalCompleted: boolean; day: string }>()
const emit = defineEmits<{ balance: [coins?: number]; tasks: []; badges: [keeper: boolean] }>()
const snapshot = shallowRef<Awaited<ReturnType<typeof readHome>>>()
const panel = ref<'shop' | 'bag' | 'coins' | 'slot' | 'guide' | 'pet'>()
const petName = ref('')
const petVisible = ref(true)
const petReaction = ref('')
let reactionCount = 0
const active = ref('')
const dialogAnchor = ref<HTMLElement>()
const confirmation = ref<HTMLElement>()
const response = ref<HTMLElement>()
const petDock = ref<HTMLButtonElement>()
const error = ref('')
const loadError = ref(false)
const retry = ref(0)
const notice = ref('')
const busy = ref(false)
const layout = computed(() => homeSceneForTextbook(props.textbookId))
const currentPet = computed(() => {
  const home = snapshot.value
  if (!home) return undefined
  const name = home.hasSavedPet ? home.pet.name : layout.value.petDefaultName ?? home.pet.name
  return { ...home.pet, name }
})
const order = ref<{ itemId: string; requestId: string; revision: number }>()
const pendingRefund = ref<{ itemId: string; purchaseId: string; coins: number; revision: number }>()
const pendingUpgrade = ref<{ target: string; revision: number }>()
const pendingPlacement = ref<HomeItem>()
const shopItems = homeItems.filter(({ price }) => !!price)
const inventory = computed(() => {
  const current = snapshot.value
  return current?.inventory.map((entry) => ({
    ...entry, item: homeItem(entry.itemId), refund: current.refundable.get(entry.itemId),
  })) ?? []
})
const counts = computed(() => new Map(snapshot.value?.inventory.map(({ itemId, quantity }) => [itemId, quantity])))
const placementSlots = (item: HomeItem) => layout.value.slots.filter(({ allowedItemTypes, unlockLevel }) =>
  (snapshot.value?.level ?? 0) >= unlockLevel && allowedItemTypes.includes(item.type))
const placementChoices = computed(() => {
  const item = pendingPlacement.value
  if (!item) return []
  return placementSlots(item).map((location) => ({
    ...location,
    current: homeItem(snapshot.value?.state.slots.find(({ slotId }) => slotId === location.id)?.currentItemId),
  }))
})
const slot = computed(() => layout.value.slots.find(({ id }) => id === active.value))
const slotItem = computed(() => homeItem(snapshot.value?.state.slots.find(({ slotId }) => slotId === active.value)?.currentItemId))
const offered = computed(() => homeItems.filter((item) =>
  slot.value?.allowedItemTypes.includes(item.type) && (counts.value.get(item.id) ?? 0) > 0))
const house = computed(() => homeItem(snapshot.value?.state.slots.find(({ slotId }) => slotId === houseSlotId)?.currentItemId))
const upgrade = computed(() => houseUpgrades.find(({ from }) => from === house.value?.id))
const nextHouse = computed(() => homeItem(upgrade.value?.to))
const houseStage = computed(() => layout.value.houseStages?.[house.value?.id ?? ''])
const nextHouseStage = computed(() => layout.value.houseStages?.[nextHouse.value?.id ?? ''])
const housePreview = computed(() => houseStage.value ? [houseStage.value.building, ...houseStage.value.scenery] : undefined)
const nextHousePreview = computed(() => nextHouseStage.value ? [nextHouseStage.value.building, ...nextHouseStage.value.scenery] : undefined)
const pendingUpgradeName = computed(() => {
  const target = pendingUpgrade.value?.target
  return layout.value.houseStages?.[target ?? '']?.label ?? homeItem(target)?.label
})
const canUpgrade = computed(() => !!upgrade.value && (snapshot.value?.level ?? 0) >= upgrade.value.level
  && (snapshot.value?.coins ?? 0) >= upgrade.value.coins
  && upgrade.value.cost.every(({ itemId, quantity }) => (counts.value.get(itemId) ?? 0) >= quantity))
const selectedShopItem = computed(() => homeItem(order.value?.itemId))
const selectedRefundItem = computed(() => homeItem(pendingRefund.value?.itemId))
const guide = computed(() => props.goalCompleted ? guideMessages.complete : props.taskStarted ? guideMessages.started
  : (snapshot.value?.level ?? 0) > 1 ? guideMessages.level
    : snapshot.value?.achievements.length ? guideMessages.badges : guideMessages.ready)
const speaker = computed(() => {
  switch (panel.value) {
    case 'shop': return homeDialogues.merchant.speaker
    case 'guide': return homeDialogues.guide.speaker
    case 'bag': return '我的背包'
    case 'coins': return '金币流水'
    case 'pet': return currentPet.value?.name ?? '宠物'
    default: return slot.value?.label ?? '家园'
  }
})
const character = computed(() => layout.value.characters.find(({ id }) => id === active.value))

watch([() => props.studentId, retry], ([userId], _, onCleanup) => {
  snapshot.value = undefined
  loadError.value = false
  panel.value = undefined
  active.value = ''
  order.value = undefined
  pendingRefund.value = undefined
  pendingUpgrade.value = undefined
  pendingPlacement.value = undefined
  error.value = ''
  notice.value = ''
  reactionCount = 0
  busy.value = false
  emit('balance')
  const subscription = watchHome(userId).subscribe({
    next(value) {
      snapshot.value = value
      loadError.value = false
      emit('balance', value.coins)
    },
    error() { loadError.value = true },
  })
  onCleanup(() => subscription.unsubscribe())
}, { immediate: true })

function open(next: typeof panel.value, object = '') {
  if (busy.value) return
  const petHotspotRemoved = !next && active.value === starterPet.slotId && !snapshot.value?.pet.visible
  panel.value = next
  active.value = object
  order.value = undefined
  pendingRefund.value = undefined
  pendingUpgrade.value = undefined
  pendingPlacement.value = undefined
  error.value = ''
  notice.value = ''
  if (next === 'pet' && currentPet.value) {
    petName.value = currentPet.value.name
    petVisible.value = currentPet.value.visible
    petReaction.value = ''
  }
  if (petHotspotRemoved) void nextTick(() => petDock.value?.focus({ preventScroll: true }))
}

function activate(id: string) {
  if (busy.value) return
  if (id === starterPet.slotId) {
    open('pet', id)
    greetPet()
    return
  }
  const character = layout.value.characters.find((item) => item.id === id)
  if (character?.role === 'badges') emit('badges', true)
  else if (character?.role === 'shop') open('shop', id)
  else if (character?.role === 'guide') open('guide', id)
  else open('slot', id)
}

function greetPet() {
  const reactions = layout.value.petReactions ?? starterPet.reactions
  petReaction.value = reactions[reactionCount++ % reactions.length]
}

async function showTasks() {
  open(undefined)
  await nextTick()
  emit('tasks')
}

async function showBadges() {
  open(undefined)
  await nextTick()
  emit('badges', false)
}

function restriction(item: HomeItem) {
  if (!snapshot.value) return '正在读取余额'
  if (item.achievementId && !snapshot.value.achievements.includes(item.achievementId)) return '需要「初次启程」勋章'
  if ((item.price ?? 0) > snapshot.value.coins) return '金币不足'
  return ''
}

async function change(action: (userId: string, revision: number) => Promise<unknown>, message: string) {
  if (busy.value || !snapshot.value) return
  const { userId, revision } = snapshot.value.state
  busy.value = true
  notice.value = ''
  error.value = ''
  try {
    await action(userId, revision)
    const current = await readHome(userId).catch(() => undefined)
    if (props.studentId !== userId) return
    if (current && current.state.revision >= (snapshot.value?.state.revision ?? 0)) {
      snapshot.value = current
      emit('balance', current.coins)
    }
    notice.value = message
  } catch (cause) {
    if (props.studentId === userId) error.value = cause instanceof Error ? cause.message : '操作失败，请重试。'
  } finally {
    if (props.studentId === userId) {
      busy.value = false
      order.value = undefined
      pendingRefund.value = undefined
      pendingUpgrade.value = undefined
      pendingPlacement.value = undefined
      void nextTick(() => response.value?.focus())
    }
  }
}

function beginPurchase(item: HomeItem) {
  if (!snapshot.value || busy.value || restriction(item)) return
  order.value = {
    itemId: item.id, requestId: crypto.getRandomValues(new Uint32Array(4)).join('-'), revision: snapshot.value.state.revision,
  }
  void nextTick(() => confirmation.value?.focus())
}

function confirmPurchase() {
  const selection = order.value
  const item = selectedShopItem.value
  if (!selection || !item) return
  void change((userId) => buyHomeItem(userId, item.id, selection.requestId, selection.revision), `已购买${item.label}，请在背包查看。`)
}

function beginRefund(itemId: string) {
  if (!snapshot.value || busy.value) return
  const refund = snapshot.value.refundable.get(itemId)
  if (!refund) return
  error.value = ''
  notice.value = ''
  pendingRefund.value = { ...refund, itemId, revision: snapshot.value.state.revision }
  void nextTick(() => confirmation.value?.focus())
}

function confirmRefund() {
  const selection = pendingRefund.value
  const item = selectedRefundItem.value
  if (!selection || !item) return
  void change((userId) => refundHomeItem(userId, item.id, selection.purchaseId, selection.revision),
    `已退回 1 件${item.label}，${selection.coins} 金币已退回。`)
}

function beginPlacement(item: HomeItem) {
  if (busy.value || !(counts.value.get(item.id) ?? 0) || !placementSlots(item).length) return
  notice.value = ''
  error.value = ''
  pendingPlacement.value = item
  void nextTick(() => confirmation.value?.focus())
}

function decorate(slotId: string, itemId: string | null) {
  void change((userId, revision) => setHomeDecoration(userId, slotId, itemId, revision),
    itemId ? '装饰已放置。' : '已移除装饰并放回背包。')
}

function beginUpgrade() {
  if (!canUpgrade.value || !snapshot.value || !upgrade.value) return
  pendingUpgrade.value = { target: upgrade.value.to, revision: snapshot.value.state.revision }
  void nextTick(() => confirmation.value?.focus())
}

function confirmUpgrade() {
  const selection = pendingUpgrade.value
  if (!selection) return
  const name = layout.value.houseStages?.[selection.target]?.label ?? homeItem(selection.target)?.label
  void change((userId) => upgradeHome(userId, selection.target, selection.revision),
    `房屋已升级为${name}。`)
}

function savePet() {
  const name = petName.value.trim()
  if (!validPetName(name)) {
    notice.value = ''
    error.value = `请输入 1～${petNameLimit} 个字符的宠物名字。`
    void nextTick(() => response.value?.focus())
    return
  }
  const visible = petVisible.value
  void change((userId) => saveHomePet(userId, { name, visible }), '宠物设置已保存。')
}

defineExpose({ dialogAnchor })
</script>

<template>
  <section class="home-world" aria-labelledby="world-title">
    <div class="world-frame">
      <header class="world-frame-heading">
        <div><AppIcon name="home" :size="20" /><h2 id="world-title">我的家园</h2></div>
        <span v-if="house">{{ houseStage?.label ?? house.label }}</span>
      </header>
      <div ref="dialogAnchor">
        <div v-if="loadError" class="world-loading" role="alert">
          <p>家园读取失败。</p>
          <button class="button game-button" type="button" @click="retry++">重新读取</button>
        </div>
        <WorldScene v-else-if="snapshot && currentPet" :layout="layout" :placements="snapshot.state.slots" :pet="currentPet" :active="active" @activate="activate" />
        <p v-else class="world-loading" role="status">正在读取家园…</p>
        <div class="world-dock" role="group" aria-label="家园快捷操作">
          <button class="button game-button" type="button" :disabled="!snapshot || busy" aria-haspopup="dialog" :aria-expanded="panel === 'shop'"
            @click="open('shop', 'merchant')"><AppIcon name="layers" :size="17" /> 商店</button>
          <button class="button game-button" type="button" :disabled="!snapshot || busy" aria-haspopup="dialog" :aria-expanded="panel === 'bag'"
            @click="open('bag')"><AppIcon name="book" :size="17" /> 背包</button>
          <button ref="petDock" class="button game-button" type="button" :disabled="!snapshot || busy" aria-haspopup="dialog" :aria-expanded="panel === 'pet'"
            @click="open('pet')"><AppIcon name="spark" :size="17" /> 宠物</button>
        </div>
      </div>
    </div>
    <p v-if="snapshot" class="muted world-hint"><AppIcon name="plus" :size="16" /> 点击小屋、角色或场景里的加号进行互动。</p>

    <GameDialog :open="!!panel && !!snapshot" :anchor="dialogAnchor" :title="speaker" :busy="busy" @dismiss="open(undefined)">
      <template #portrait>
        <HomeSprite v-if="character" :asset-id="character.assetId" :frame="character" />
        <HomeSprite v-else-if="panel === 'pet'" :asset-id="layout.petAssetId" />
        <HomeSprite v-else-if="slot?.slotType === 'house' && houseStage?.building.assetId"
          :asset-id="houseStage.building.assetId" :frame="houseStage.building" />
        <HomeSprite v-else-if="slotItem" :asset-id="slotItem.assetId" :frame="slot" />
        <AppIcon v-else :name="panel === 'bag' ? 'layers' : panel === 'coins' ? 'spark' : 'home'" :size="23" />
      </template>

      <template v-if="panel && snapshot">
        <p v-if="notice" ref="response" class="game-speech is-success" tabindex="-1" role="status">{{ notice }}</p>
        <p v-if="error" ref="response" class="game-speech is-error" tabindex="-1" role="alert">{{ error }}</p>
        <p v-if="busy" class="muted" role="status">正在处理…</p>

        <template v-if="panel === 'shop'">
          <p v-if="!notice && !error && !selectedShopItem" class="game-speech">{{ homeDialogues.merchant.greeting }}</p>
          <p class="world-balance">余额 <strong>{{ snapshot.coins }}</strong> 金币</p>
          <template v-if="selectedShopItem">
            <p ref="confirmation" tabindex="-1" class="game-speech">花 {{ selectedShopItem.price }} 金币购买 1 件{{ selectedShopItem.label }}？</p>
            <GameItemSlot :label="selectedShopItem.label" :asset-id="selectedShopItem.assetId" />
            <div class="actions game-replies">
              <button class="button game-button" type="button" :disabled="busy" @click="order = undefined">取消</button>
              <button class="button game-button primary" type="button" :disabled="busy || !!restriction(selectedShopItem)"
                @click="confirmPurchase">确认购买</button>
            </div>
          </template>
          <div v-show="!selectedShopItem" class="world-shop-items">
            <GameItemPager :count="shopItems.length" v-slot="{ start, end }">
              <ul class="game-item-grid">
                <li v-for="item in shopItems.slice(start, end)" :key="item.id">
                  <GameItemSlot :label="item.label" :asset-id="item.assetId">
                    <p class="muted">{{ homeItemTypes[item.type] }} · {{ item.price }} 金币</p>
                    <p class="muted">背包 {{ counts.get(item.id) ?? 0 }} 件</p>
                    <p v-if="restriction(item)" class="muted">{{ restriction(item) }}</p>
                    <button class="button game-button" type="button" :disabled="busy || !!restriction(item)" @click="beginPurchase(item)">购买</button>
                  </GameItemSlot>
                </li>
              </ul>
            </GameItemPager>
            <div class="actions game-replies">
              <button class="button game-button" type="button" :disabled="busy" @click="open('bag')">打开背包</button>
            </div>
          </div>
        </template>

        <template v-else-if="panel === 'bag'">
          <template v-if="pendingPlacement">
            <p ref="confirmation" class="game-speech" tabindex="-1">把{{ pendingPlacement.label }}放在哪里？</p>
            <ul class="game-item-grid">
              <li v-for="location in placementChoices" :key="location.id">
                <GameItemSlot :label="location.label" :asset-id="location.current?.assetId">
                  <p v-if="location.current" class="muted">当前摆放：{{ location.current.label }}</p>
                  <button class="button game-button" type="button" :disabled="busy || location.current?.id === pendingPlacement?.id"
                    @click="pendingPlacement && decorate(location.id, pendingPlacement.id)">
                    {{ location.current?.id === pendingPlacement.id ? '已摆放' : location.current ? '替换并放回旧物' : '放到这里' }}
                  </button>
                </GameItemSlot>
              </li>
            </ul>
            <div class="actions game-replies">
              <button class="button game-button" type="button" :disabled="busy" @click="pendingPlacement = undefined">返回背包</button>
            </div>
          </template>
          <template v-else-if="pendingRefund && selectedRefundItem">
            <p ref="confirmation" class="game-speech" tabindex="-1">退回 1 件{{ selectedRefundItem.label }}，拿回 {{ pendingRefund.coins }} 金币？</p>
            <div class="actions game-replies">
              <button class="button game-button" type="button" :disabled="busy" @click="pendingRefund = undefined">取消</button>
              <button class="button game-button primary" type="button" :disabled="busy" @click="confirmRefund">确认退货</button>
            </div>
          </template>
          <div v-show="!pendingRefund && !pendingPlacement" class="world-shop-items">
            <p v-if="!inventory.length && !notice" class="game-speech">背包还是空的。</p>
            <GameItemPager v-if="inventory.length" :count="inventory.length" v-slot="{ start, end }">
              <ul class="game-item-grid">
                <li v-for="entry in inventory.slice(start, end)" :key="entry.itemId">
                  <GameItemSlot :label="entry.item?.label ?? entry.itemId" :asset-id="entry.item?.assetId" :quantity="'× ' + entry.quantity">
                    <p v-if="entry.item" class="muted">{{ homeItemTypes[entry.item.type] }}</p>
                    <button v-if="entry.item && placementSlots(entry.item).length" class="button game-button" type="button"
                      :disabled="busy" :aria-label="'摆放：' + entry.item.label" @click="beginPlacement(entry.item)">摆放</button>
                    <button v-if="entry.refund" class="button game-button" type="button" :disabled="busy"
                      :aria-label="'退货：' + (entry.item?.label ?? entry.itemId)" @click="beginRefund(entry.itemId)">退货</button>
                  </GameItemSlot>
                </li>
              </ul>
            </GameItemPager>
            <div class="actions game-replies">
              <button class="button game-button" type="button" @click="open('coins')">金币流水</button>
              <button class="button game-button" type="button" @click="open('shop', 'merchant')">去商店</button>
            </div>
          </div>
        </template>

        <template v-else-if="panel === 'coins'">
          <CoinLedger :student-id="studentId" :day="day" />
          <div class="actions game-replies">
            <button class="button game-button" type="button" @click="open('bag')">返回背包</button>
          </div>
        </template>

        <template v-else-if="panel === 'guide'">
          <p class="game-speech">{{ guide }}</p>
          <div class="actions game-replies">
            <button class="button game-button" type="button" @click="showBadges">查看成长与勋章</button>
            <button class="button game-button primary" type="button" @click="showTasks">查看今日任务</button>
          </div>
        </template>

        <template v-else-if="panel === 'pet'">
          <p class="game-speech" role="status">{{ petReaction ? (currentPet?.name ?? '') + petReaction : '可以和宠物打个招呼，也可以给它换个名字。' }}</p>
          <div class="actions game-replies">
            <button class="button game-button" type="button" :disabled="busy || !snapshot.pet.visible" @click="greetPet">打招呼</button>
          </div>
          <form class="pet-form game-tile" @submit.prevent="savePet">
            <label for="home-pet-name">宠物名字</label>
            <input id="home-pet-name" v-model="petName" type="text" :maxlength="petNameLimit * 2" required :disabled="busy" data-dialog-initial-focus />
            <label class="pet-visibility"><input v-model="petVisible" type="checkbox" :disabled="busy" /> 在家园显示宠物</label>
            <button class="button game-button primary" type="submit" :disabled="busy">保存设置</button>
          </form>
        </template>

        <template v-else-if="slot?.slotType === 'house'">
          <p v-if="!notice && !error && !pendingUpgrade" class="game-speech">{{ upgrade ? '达到学习等级、备齐材料和金币，就可以扩建房屋。' : '房屋已完成全部升级。' }}</p>
          <ul class="game-item-grid">
            <li v-if="house">
              <GameItemSlot :label="houseStage?.label ?? house.label" :asset-id="house.assetId" :frame="slot" :objects="housePreview">
                <p>当前房屋 · Lv. {{ house.houseLevel }}</p>
              </GameItemSlot>
            </li>
            <li v-if="upgrade && nextHouse">
              <GameItemSlot :label="nextHouseStage?.label ?? nextHouse.label" :asset-id="nextHouse.assetId" :frame="slot" :objects="nextHousePreview">
                <p>下一等级 · Lv. {{ nextHouse.houseLevel }}</p>
                <p class="muted">学习等级 {{ snapshot.level }} / {{ upgrade.level }}</p>
              </GameItemSlot>
            </li>
          </ul>
          <template v-if="upgrade">
            <p class="world-balance">升级需要 <strong>{{ upgrade.coins }}</strong> 金币 · 余额 {{ snapshot.coins }}<span v-if="snapshot.coins < upgrade.coins"> · 金币不足</span></p>
            <ul class="game-item-grid" aria-label="升级材料，已有数量与所需数量">
              <li v-for="material in upgrade.cost" :key="material.itemId">
                <GameItemSlot :label="homeItem(material.itemId)?.label ?? material.itemId" :asset-id="homeItem(material.itemId)?.assetId"
                  :quantity="(counts.get(material.itemId) ?? 0) + ' / ' + material.quantity">
                  <p v-if="(counts.get(material.itemId) ?? 0) < material.quantity" class="muted">材料不足</p>
                </GameItemSlot>
              </li>
            </ul>
            <p v-if="pendingUpgrade" ref="confirmation" tabindex="-1" class="game-speech">要用 {{ upgrade.coins }} 金币和上面的材料升级为{{ pendingUpgradeName }}吗？</p>
            <div v-if="pendingUpgrade" class="actions game-replies">
              <button class="button game-button" type="button" :disabled="busy" @click="pendingUpgrade = undefined">取消</button>
              <button class="button game-button primary" type="button" :disabled="busy || !canUpgrade || pendingUpgrade.target !== upgrade.to"
                @click="confirmUpgrade">确认升级</button>
            </div>
            <div v-else class="actions game-replies">
              <button class="button game-button" type="button" :disabled="busy" @click="open('shop', 'merchant')">去商店找材料</button>
              <button class="button game-button primary" type="button" :disabled="busy || !canUpgrade" @click="beginUpgrade">升级房屋</button>
            </div>
          </template>
        </template>

        <template v-else-if="slot">
          <p v-if="!notice && !error" class="game-speech">{{ slotItem ? `当前放置了${slotItem.label}。` : '这个位置还没有装饰。' }}</p>
          <p class="muted">可放置 {{ slot.allowedItemTypes.map((type) => homeItemTypes[type]).join('、') }}</p>
          <p v-if="snapshot.level < slot.unlockLevel" class="game-speech">需要 Lv. {{ slot.unlockLevel }} 解锁。</p>
          <template v-else>
            <ul v-if="offered.length" class="game-item-grid">
              <li v-for="item in offered" :key="item.id">
                <GameItemSlot :label="item.label" :asset-id="item.assetId" :quantity="'× ' + counts.get(item.id)">
                  <button class="button game-button" type="button" :disabled="busy || item.id === slotItem?.id"
                    @click="decorate(slot.id, item.id)">{{ item.id === slotItem?.id ? '当前装饰' : slotItem ? '换成这个' : '放置' }}</button>
                </GameItemSlot>
              </li>
            </ul>
            <p v-else-if="!slotItem" class="muted">背包里还没有适合这个位置的物品。</p>
            <div class="actions game-replies">
              <button v-if="slotItem" class="button game-button" type="button" :disabled="busy" @click="decorate(slot.id, null)">移除并放回背包</button>
              <button v-if="!offered.length" class="button game-button primary" type="button" :disabled="busy" @click="open('shop', 'merchant')">去商店挑选</button>
            </div>
          </template>
        </template>
      </template>
    </GameDialog>
  </section>
</template>

<style scoped>
.pet-form { display: grid; gap: 8px; justify-items: start; padding: 10px; }
.pet-form input[type="text"] {
  min-height: 44px; width: min(100%, 280px); padding: 7px 10px; color: var(--game-ink);
  border: 2px solid var(--game-stone-edge); border-radius: 2px; background: var(--game-warm-white);
  scroll-margin-block: 12px;
}
.pet-visibility { display: flex; align-items: center; min-height: 36px; gap: 8px; }
.pet-visibility input { accent-color: var(--game-grass); }
.home-world { min-width: 0; display: grid; gap: 9px; align-content: start; }
.world-frame {
  min-width: 0;
  background: var(--game-wood-dark);
  border: 3px solid var(--game-edge);
  box-shadow: var(--game-shadow);
}
.world-frame-heading {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 3px 8px;
  min-height: 39px;
  padding: 4px 9px;
  border-block: 2px solid var(--game-wood-light);
  color: var(--game-warm-white);
  background: var(--game-wood);
}
.world-frame-heading div { display: flex; align-items: center; gap: 5px; }
.world-frame-heading h2 { font-size: 1.03rem; }
.world-frame-heading span { font-size: .8rem; }
.world-dock { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 5px; padding: 5px; }
.world-dock .button { min-width: 0; gap: 4px; padding: 5px 2px; font-size: .86rem; }
.world-balance { justify-self: end; padding: 3px 8px; border: 2px solid var(--game-gold-dark); color: var(--game-gold-dark); }
.world-balance strong { font-family: var(--game-number-font); }
.world-shop-items { display: grid; gap: 8px; }
.world-loading { min-height: 120px; padding: 14px; background: var(--game-sky); }
.world-loading .button { margin-top: 8px; }
.world-hint { display: flex; gap: 5px; align-items: center; font-size: .82rem; color: var(--game-muted); }
.world-hint svg { flex: none; }
</style>
