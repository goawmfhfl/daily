import type { TalkGender } from "@/lib/types";

/**
 * 준비된 회화 상황. 첫 말과 미리 보는 표현은 난이도에 맞춰 시작할 때 AI가 만든다.
 * 장면·미션은 한국어로, 2인칭("당신은 …")으로 쓴다.
 */

export type TalkCategory = "daily" | "travel" | "people" | "work";

export const TALK_CATEGORY_LABEL: Record<TalkCategory, string> = {
  daily: "일상",
  travel: "여행",
  people: "사람",
  work: "일 · 문제 해결",
};

export interface TalkPreset {
  id: string;
  category: TalkCategory;
  /** 화면 아이콘 이름 (talk-home 의 표에서 고른다) */
  icon: string;
  title: string;
  /** 목록에 보일 한 줄 */
  summary: string;
  setting: string;
  ai_role: string;
  user_role: string;
  ai_gender: TalkGender;
  goals: string[];
}

export const TALK_PRESETS: TalkPreset[] = [
  {
    id: "cafe",
    category: "daily",
    icon: "coffee",
    title: "카페에서 주문하기",
    summary: "음료를 고르고 크기·온도를 정해 결제까지",
    setting: "상하이의 한 프랜차이즈 카페. 점심시간이라 줄이 조금 있어요. 당신 차례가 되었고, 바리스타가 주문을 받으려 해요.",
    ai_role: "카페 바리스타",
    user_role: "손님",
    ai_gender: "female",
    goals: ["마시고 싶은 음료를 주문하기", "크기와 따뜻한지·차가운지 말하기", "결제 방법을 말하고 계산하기"],
  },
  {
    id: "restaurant",
    category: "daily",
    icon: "utensils",
    title: "식당에서 음식 주문하기",
    summary: "추천 메뉴를 묻고, 맵기를 맞춰 주문",
    setting: "베이징의 작은 쓰촨 요리 식당. 메뉴판이 온통 한자라 무엇을 시킬지 고민 중이에요. 종업원이 주문을 받으러 왔어요.",
    ai_role: "식당 종업원",
    user_role: "손님",
    ai_gender: "male",
    goals: ["추천 메뉴를 물어보기", "맵기를 정해서 음식 주문하기", "계산서를 달라고 하고 계산하기"],
  },
  {
    id: "market",
    category: "daily",
    icon: "shopping-basket",
    title: "마트에서 물건 찾기",
    summary: "찾는 물건의 위치를 묻고 계산대에서 결제",
    setting: "동네 큰 마트. 우유와 휴지를 사러 왔는데 어디 있는지 모르겠어요. 진열대를 정리하던 직원에게 말을 걸어요.",
    ai_role: "마트 직원",
    user_role: "손님",
    ai_gender: "female",
    goals: ["찾는 물건이 어디 있는지 묻기", "다른 맛이나 크기가 있는지 묻기", "봉투가 필요한지 답하고 계산하기"],
  },
  {
    id: "taxi",
    category: "travel",
    icon: "car",
    title: "택시 타고 목적지 가기",
    summary: "목적지를 말하고 시간을 묻고 내릴 때 결제",
    setting: "공항에서 시내 호텔로 가는 택시에 막 탔어요. 기사님이 어디로 가냐고 물어요.",
    ai_role: "택시 기사",
    user_role: "승객",
    ai_gender: "male",
    goals: ["목적지를 말하기", "얼마나 걸리는지 물어보기", "요금을 내고 영수증을 받기"],
  },
  {
    id: "hotel",
    category: "travel",
    icon: "bed",
    title: "호텔 체크인",
    summary: "예약을 확인하고 조식·와이파이 묻기",
    setting: "저녁 늦게 호텔에 도착했어요. 프런트 직원이 반갑게 맞아 줘요. 예약은 당신 이름으로 되어 있어요.",
    ai_role: "호텔 프런트 직원",
    user_role: "투숙객",
    ai_gender: "female",
    goals: ["예약했다고 말하고 이름 알려 주기", "조식 시간과 장소 물어보기", "와이파이 비밀번호 물어보기"],
  },
  {
    id: "directions",
    category: "travel",
    icon: "map",
    title: "길 묻기",
    summary: "지하철역 가는 길과 걸리는 시간 묻기",
    setting: "처음 와 본 동네에서 휴대폰 배터리가 꺼졌어요. 지하철역을 찾아야 해서 지나가던 사람에게 말을 걸어요.",
    ai_role: "길 가던 현지인",
    user_role: "여행자",
    ai_gender: "female",
    goals: ["지하철역이 어디인지 묻기", "걸어서 얼마나 걸리는지 묻기", "알아들은 길을 확인하고 고맙다고 말하기"],
  },
  {
    id: "bargain",
    category: "travel",
    icon: "shirt",
    title: "옷 가게에서 흥정하기",
    summary: "다른 색·사이즈를 묻고 값을 깎아 보기",
    setting: "야시장의 작은 옷 가게. 마음에 드는 티셔츠가 있는데 가격표가 없어요. 사장님이 다가와요.",
    ai_role: "옷 가게 사장님",
    user_role: "손님",
    ai_gender: "female",
    goals: ["다른 색이나 사이즈가 있는지 묻기", "가격을 묻고 깎아 달라고 하기", "사거나, 정중하게 거절하기"],
  },
  {
    id: "first-meet",
    category: "people",
    icon: "hand",
    title: "처음 만난 사람과 자기소개",
    summary: "언어교환 모임에서 서로 소개하고 취미 묻기",
    setting: "언어교환 모임에 처음 나왔어요. 옆자리에 앉은 중국인이 먼저 인사를 건네요.",
    ai_role: "언어교환 모임의 중국인",
    user_role: "모임에 처음 온 한국인",
    ai_gender: "male",
    goals: ["이름과 어디서 왔는지 소개하기", "하는 일이나 공부하는 것 말하기", "상대의 취미를 묻고 내 취미 말하기"],
  },
  {
    id: "weekend",
    category: "people",
    icon: "calendar",
    title: "친구와 주말 약속 잡기",
    summary: "할 일을 제안하고 시간·장소 정하기",
    setting: "중국인 친구에게서 전화가 왔어요. 이번 주말에 시간 있냐고 물어요.",
    ai_role: "중국인 친구",
    user_role: "친구",
    ai_gender: "female",
    goals: ["주말에 하고 싶은 것을 제안하기", "만날 시간과 장소 정하기", "정한 약속을 다시 확인하기"],
  },
  {
    id: "pharmacy",
    category: "work",
    icon: "pill",
    title: "약국에서 증상 말하기",
    summary: "아픈 곳을 설명하고 먹는 법 묻기",
    setting: "어제부터 목이 아프고 열이 조금 나요. 숙소 근처 약국에 들어갔어요. 약사가 어디가 불편하냐고 물어요.",
    ai_role: "약사",
    user_role: "손님",
    ai_gender: "male",
    goals: ["증상을 설명하기", "약을 어떻게 먹는지 묻기", "가격을 묻고 계산하기"],
  },
  {
    id: "refund",
    category: "work",
    icon: "receipt",
    title: "물건 교환 · 환불하기",
    summary: "문제를 설명하고 교환이나 환불 받기",
    setting: "어제 산 이어폰 한쪽이 안 들려요. 영수증을 들고 산 가게에 다시 왔어요. 직원이 무엇을 도와줄지 물어요.",
    ai_role: "전자제품 매장 직원",
    user_role: "손님",
    ai_gender: "female",
    goals: ["무엇이 문제인지 설명하기", "언제 샀는지 말하고 영수증 보여 주기", "교환이나 환불을 받기로 정하기"],
  },
  {
    id: "coworker",
    category: "work",
    icon: "briefcase",
    title: "회사 동료와 첫 점심",
    summary: "첫 출근 날 동료와 인사하고 점심 먹기",
    setting: "중국 회사에 첫 출근한 날이에요. 옆자리 동료가 점심을 같이 먹자며 말을 걸어요.",
    ai_role: "옆자리 동료",
    user_role: "새로 온 직원",
    ai_gender: "male",
    goals: ["내 이름과 맡은 일 소개하기", "무엇을 먹을지 함께 정하기", "회사 생활에 대해 하나 물어보기"],
  },
];

export function findPreset(id: string | null | undefined) {
  return TALK_PRESETS.find((p) => p.id === id) ?? null;
}
