import type { RewardKind } from '../../types/rewards'

export const coinEntryLabels: Record<RewardKind, string> = {
  'daily-goal': '每日学习目标', 'daily-review': '每日复习完成',
  'unit-practice-day': '每日单元自测任务',
  'unit-test': '单元测试基础', 'unit-test-performance': '单元测试表现', 'streak': '连续学习里程碑',
  'badge-claim': '勋章奖励', 'home-purchase': '商店购买', 'home-refund': '商店退款',
  'home-upgrade': '房屋升级', 'new-word': '新词学习', 'meaning-answer': '词义练习',
  'spelling-answer': '拼写练习', 'meaning-review': '词义复习', 'spelling-review': '拼写复习', 'personal-added': '添加个人生词',
}
