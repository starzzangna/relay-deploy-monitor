export const stages = ['준비', '빌드', '테스트', '배포', '검증'] as const
export type Status = '진행 중' | '성공' | '실패'
export type Action = 'pause' | 'resume' | 'duplicate' | 'reverse' | 'finish' | 'restart'
export const actions: Action[] = ['pause', 'resume', 'duplicate', 'reverse', 'finish', 'restart']
export type Job = {
  id: string
  service: string
  env: 'Production' | 'Staging' | 'Preview'
  branch: string
  hash: string
  start: number
  status: Status
  end?: number
}
export type Log = {
  job: string
  seq: number
  at: number
  stage: number
  level: 'INFO' | 'DONE' | 'WARN' | 'ERROR'
  text: string
  terminal?: '성공' | '실패'
}
export type Batch = { events: Log[]; head: number; paused: boolean }
export const heartbeat = 1000
export const deadline = 3200
export const pollDelay = 1500
