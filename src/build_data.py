"""Build src/data.js from football-data.co.uk 2026/27 CSVs + FotMob UCL JSON.

Raw files live in data/raw/2026-27/{PL,PD,SA,BL1,FL1}.csv and ucl.json.
Usage: python src/build_data.py
"""
import csv
import datetime as dt
import json
import os
import sys
import unicodedata

sys.stdout.reconfigure(encoding='utf-8')

RAW_DIR = 'data/raw/2026-27'
OUT_DIR = 'src'
SEASON = '2026/27'

LEAGUES = [
    ('PL', '英超', 'Premier League', '英格兰', '#a78bfa'),
    ('PD', '西甲', 'La Liga', '西班牙', '#fb7185'),
    ('SA', '意甲', 'Serie A', '意大利', '#38bdf8'),
    ('BL1', '德甲', 'Bundesliga', '德国', '#facc15'),
    ('FL1', '法甲', 'Ligue 1', '法国', '#f472b6'),
]

# football-data.co.uk club name -> (Chinese name, 3-letter code)
CN = {
    # Premier League
    'Arsenal': ('阿森纳', 'ARS'),    'Aston Villa': ('阿斯顿维拉', 'AVL'),
    'Bournemouth': ('伯恩茅斯', 'BOU'),
    'Brentford': ('布伦特福德', 'BRE'),
    'Brighton': ('布莱顿', 'BHA'),
    'Chelsea': ('切尔西', 'CHE'),
    'Coventry': ('考文垂', 'COV'),
    'Crystal Palace': ('水晶宫', 'CRY'),
    'Everton': ('埃弗顿', 'EVE'),
    'Fulham': ('富勒姆', 'FUL'),
    'Hull': ('赫尔城', 'HUL'),
    'Ipswich': ('伊普斯维奇', 'IPS'),
    'Leeds': ('利兹联', 'LEE'),
    'Liverpool': ('利物浦', 'LIV'),
    'Man City': ('曼城', 'MCI'),
    'Man United': ('曼联', 'MUN'),
    'Newcastle': ('纽卡斯尔联', 'NEW'),
    "Nott'm Forest": ('诺丁汉森林', 'NFO'),
    'Sunderland': ('桑德兰', 'SUN'),
    'Tottenham': ('托特纳姆热刺', 'TOT'),
    # La Liga
    'Alaves': ('阿拉维斯', 'ALA'),
    'Ath Bilbao': ('毕尔巴鄂竞技', 'ATH'),
    'Ath Madrid': ('马德里竞技', 'ATM'),
    'Barcelona': ('巴塞罗那', 'BAR'),
    'Betis': ('皇家贝蒂斯', 'BET'),
    'Celta': ('塞尔塔', 'CEL'),
    'Elche': ('埃尔切', 'ELC'),
    'Espanol': ('西班牙人', 'ESP'),
    'Getafe': ('赫塔菲', 'GET'),
    'La Coruna': ('拉科鲁尼亚', 'DEP'),
    'Levante': ('莱万特', 'LEV'),
    'Malaga': ('马拉加', 'MAL'),
    'Osasuna': ('奥萨苏纳', 'OSA'),
    'Real Madrid': ('皇家马德里', 'RMA'),
    'Santander': ('桑坦德竞技', 'RAC'),
    'Sevilla': ('塞维利亚', 'SEV'),
    'Sociedad': ('皇家社会', 'RSO'),
    'Valencia': ('瓦伦西亚', 'VAL'),
    'Vallecano': ('巴列卡诺', 'RAY'),
    'Villarreal': ('比利亚雷亚尔', 'VIL'),
    # Serie A
    'Atalanta': ('亚特兰大', 'ATA'),
    'Bologna': ('博洛尼亚', 'BOL'),
    'Cagliari': ('卡利亚里', 'CAG'),
    'Como': ('科莫', 'COM'),
    'Fiorentina': ('佛罗伦萨', 'FIO'),
    'Frosinone': ('弗罗西诺内', 'FRO'),
    'Genoa': ('热那亚', 'GEN'),
    'Inter': ('国际米兰', 'INT'),
    'Juventus': ('尤文图斯', 'JUV'),
    'Lazio': ('拉齐奥', 'LAZ'),
    'Lecce': ('莱切', 'LEC'),
    'Milan': ('AC米兰', 'MIL'),
    'Monza': ('蒙扎', 'MON'),
    'Napoli': ('那不勒斯', 'NAP'),
    'Parma': ('帕尔马', 'PAR'),
    'Roma': ('罗马', 'ROM'),
    'Sassuolo': ('萨索洛', 'SAS'),
    'Torino': ('都灵', 'TOR'),
    'Udinese': ('乌迪内斯', 'UDI'),
    'Venezia': ('威尼斯', 'VEN'),
    # Bundesliga
    'Augsburg': ('奥格斯堡', 'FCA'),
    'Bayern Munich': ('拜仁慕尼黑', 'FCB'),
    'Dortmund': ('多特蒙德', 'BVB'),
    'Ein Frankfurt': ('法兰克福', 'SGE'),
    'Elversberg': ('埃尔弗斯贝格', 'ELV'),
    'FC Koln': ('科隆', 'KOE'),
    'Freiburg': ('弗赖堡', 'SCF'),
    'Hamburg': ('汉堡', 'HSV'),
    'Hoffenheim': ('霍芬海姆', 'TSG'),
    'Leverkusen': ('勒沃库森', 'B04'),
    "M'gladbach": ('门兴格拉德巴赫', 'BMG'),
    'Mainz': ('美因茨', 'MAI'),
    'Paderborn': ('帕德博恩', 'PAD'),
    'RB Leipzig': ('RB莱比锡', 'RBL'),
    'Schalke 04': ('沙尔克04', 'S04'),
    'Stuttgart': ('斯图加特', 'VFB'),
    'Union Berlin': ('柏林联合', 'UNB'),
    'Werder Bremen': ('云达不莱梅', 'SVW'),
    # Ligue 1
    'Angers': ('昂热', 'ANG'),
    'Auxerre': ('欧塞尔', 'AUX'),
    'Brest': ('布雷斯特', 'SB29'),
    'Le Havre': ('勒阿弗尔', 'HAC'),
    'Le Mans': ('勒芒', 'LEM'),
    'Lens': ('朗斯', 'RCL'),
    'Lille': ('里尔', 'LIL'),
    'Lorient': ('洛里昂', 'LOR'),
    'Lyon': ('里昂', 'OL'),
    'Marseille': ('马赛', 'OM'),
    'Monaco': ('摩纳哥', 'ASM'),
    'Nice': ('尼斯', 'NIC'),
    'Paris FC': ('巴黎FC', 'PFC'),
    'Paris SG': ('巴黎圣日耳曼', 'PSG'),
    'Rennes': ('雷恩', 'SRFC'),
    'Strasbourg': ('斯特拉斯堡', 'STR'),
    'Toulouse': ('图卢兹', 'TFC'),
    'Troyes': ('特鲁瓦', 'TRO'),
}


PLAYER_TEAM_ZH = {
    'Man City': '曼城', 'Arsenal': '阿森纳', 'Aston Villa': '阿斯顿维拉',
    'Bournemouth': '伯恩茅斯', 'Brentford': '布伦特福德', 'Brighton': '布莱顿',
    'Chelsea': '切尔西', 'Everton': '埃弗顿', 'Hull': '赫尔城', 'Leeds': '利兹联',
    'Liverpool': '利物浦', 'Alavés': '阿拉维斯', 'Athletic': '毕尔巴鄂竞技',
    'Barcelona': '巴塞罗那', 'Elche': '埃尔切', 'Espanyol': '西班牙人',
    'Osasuna': '奥萨苏纳', 'Racing': '桑坦德竞技', 'Rayo': '巴列卡诺',
    'Real Madrid': '皇家马德里', 'Villarreal': '比利亚雷亚尔', 'Málaga': '马拉加',
    'AS Roma': '罗马', 'Atalanta': '亚特兰大', 'Bologna': '博洛尼亚',
    'Como': '科莫', 'Frosinone': '弗罗西诺内', 'Genoa': '热那亚',
    'Inter Milan': '国际米兰', 'Lazio': '拉齐奥', 'Milan': 'AC米兰', 'Monza': '蒙扎',
    'Augsburg': '奥格斯堡', 'Bayern': '拜仁慕尼黑', 'Bremen': '云达不莱梅',
    'Dortmund': '多特蒙德', 'Frankfurt': '法兰克福', 'Freiburg': '弗赖堡',
    'Hamburg': '汉堡', 'Leverkusen': '勒沃库森', 'Mainz': '美因茨',
    'RB Leipzig': 'RB莱比锡', 'Auxerre': '欧塞尔', 'Brest': '布雷斯特',
    'Le Mans': '勒芒', 'Lens': '朗斯', 'Lyon': '里昂', 'Marseille': '马赛',
    'Nice': '尼斯', 'Paris FC': '巴黎FC', 'Rennes': '雷恩',
    'Strasbourg': '斯特拉斯堡', 'Toulouse': '图卢兹',
}

# ESPN leaderboard names can differ slightly from FotMob squad names. These
# aliases keep the player-photo lookup working after a fresh data fetch.
PLAYER_PHOTO_ALIASES = {
    'Oliver McBurnie': 'Oli McBurnie',
    'Pascal Gross': 'Pascal Groß',
    'Tasos Douvikas': 'Anastasios Douvikas',
    'Pio Esposito': 'Francesco Pio Esposito',
    'Albert Grønbaek': 'Albert Grønbæk',
    'Cristian Cásseres Jr.': 'Cristian Cásseres',
    'Javi Guerra': 'Javier Guerra',
}


def player_name_key(name):
    text = unicodedata.normalize('NFKD', name or '').encode('ascii', 'ignore').decode().lower()
    return ' '.join(''.join(ch if ch.isalnum() or ch == ' ' else ' ' for ch in text).split())

# UEFA Champions League 2026/27 league-phase clubs (FotMob names).
UCL_CN = {
    'Real Madrid': ('皇家马德里', 'RMA'),
    'Paris Saint-Germain': ('巴黎圣日耳曼', 'PSG'),
    'Como': ('科莫', 'COM'),
    'Barcelona': ('巴塞罗那', 'BAR'),
    'Liverpool': ('利物浦', 'LIV'),
    'Real Betis': ('皇家贝蒂斯', 'BET'),
    'Arsenal': ('阿森纳', 'ARS'),
    'Manchester City': ('曼城', 'MCI'),
    'Sporting CP': ('葡萄牙体育', 'SCP'),
    'Borussia Dortmund': ('多特蒙德', 'BVB'),
    'Aston Villa': ('阿斯顿维拉', 'AVL'),
    'Inter': ('国际米兰', 'INT'),
    'Club Brugge': ('布鲁日', 'CLB'),
    'Galatasaray': ('加拉塔萨雷', 'GAL'),
    'Bayern München': ('拜仁慕尼黑', 'FCB'),
    'Fenerbahçe': ('费内巴切', 'FEN'),
    'VfB Stuttgart': ('斯图加特', 'VFB'),
    'Atlético Madrid': ('马德里竞技', 'ATM'),
    'Manchester United': ('曼联', 'MUN'),
    'Bodø/Glimt': ('博多格林特', 'BOD'),
    'LASK': ('林茨', 'LAS'),
    'FC Porto': ('波尔图', 'POR'),
    'RB Leipzig': ('RB莱比锡', 'RBL'),
    'Villarreal': ('比利亚雷亚尔', 'VIL'),
    'Roma': ('罗马', 'ROM'),
    'Shakhtar Donetsk': ('顿涅茨克矿工', 'SHK'),
    'Viking': ('维京', 'VIK'),
    'Napoli': ('那不勒斯', 'NAP'),
    'Lille': ('里尔', 'LIL'),
    'PSV Eindhoven': ('埃因霍温', 'PSV'),
    'AEK Athens': ('雅典AEK', 'AEK'),
    'Feyenoord': ('费耶诺德', 'FEY'),
    'Sabah FK': ('萨巴赫', 'SAB'),
    'Lens': ('朗斯', 'LEN'),
    'Slavia Prague': ('布拉格斯拉维亚', 'SLA'),
    'Slovan Bratislava': ('布拉迪斯拉发斯洛万', 'SLV'),
}

UEL_CN = {
    'AFC Bournemouth': ('伯恩茅斯', 'BOU'),
    'Juventus': ('尤文图斯', 'JUV'),
    'Ferencváros': ('费伦茨瓦罗斯', 'FER'),
    'Bayer Leverkusen': ('勒沃库森', 'LEV'),
    'Benfica': ('本菲卡', 'BEN'),
    'Union St.Gilloise': ('圣吉罗斯联合', 'USG'),
    'Beşiktaş': ('贝西克塔斯', 'BES'),
    'NEC Nijmegen': ('奈梅亨', 'NEC'),
    'Olympiacos': ('奥林匹亚科斯', 'OLY'),
    'AZ Alkmaar': ('阿尔克马尔', 'AZ'),
    'Anderlecht': ('安德莱赫特', 'AND'),
    'Crystal Palace': ('水晶宫', 'CRY'),
    'Sunderland': ('桑德兰', 'SUN'),
    'Lyon': ('里昂', 'LYO'),
    'Hoffenheim': ('霍芬海姆', 'HOF'),
    'Levski Sofia': ('索非亚列夫斯基', 'LSO'),
    'Dinamo Zagreb': ('萨格勒布迪纳摩', 'DZG'),
    'Salzburg': ('萨尔茨堡', 'SAL'),
    'Viktoria Plzeň': ('比尔森胜利', 'PLZ'),
    'Milan': ('AC米兰', 'MIL'),
    'OFI Crete': ('OFI克里特', 'OFI'),
    'Rennes': ('雷恩', 'REN'),
    'Torreense': ('托里什恩斯', 'TOR'),
    'Marseille': ('马赛', 'MAR'),
    'Celtic': ('凯尔特人', 'CEL'),
    'Omonia Nicosia': ('奥莫尼亚', 'OMO'),
    'Real Sociedad': ('皇家社会', 'RSO'),
    'NK Celje': ('采列', 'CLJ'),
    'Sparta Prague': ('布拉格斯巴达', 'SPA'),
    'Jagiellonia Białystok': ('雅盖隆', 'JAG'),
    'Sturm Graz': ('格拉茨风暴', 'STU'),
    'Celta Vigo': ('塞尔塔', 'CTA'),
    'Lillestrøm': ('利勒斯特罗姆', 'LIL'),
    'Lech Poznań': ('波兹南莱赫', 'LPO'),
    'Hapoel Beer Sheva': ('贝尔谢巴夏普尔', 'HBS'),
    'Ararat Armenia': ('阿拉拉特亚美尼亚', 'ARA'),
}

UECL_CN = {
    'Monaco': ('摩纳哥', 'MON'),
    'Brighton & Hove Albion': ('布莱顿', 'BHA'),
    'St.Truiden': ('圣特雷登', 'STT'),
    'Ajax': ('阿贾克斯', 'AJA'),
    'Panathinaikos': ('帕纳辛奈科斯', 'PAN'),
    'Lugano': ('卢加诺', 'LUG'),
    'FC Twente': ('特温特', 'TWE'),
    'Trabzonspor': ('特拉布宗体育', 'TRA'),
    'Freiburg': ('弗赖堡', 'FRE'),
    'Braga': ('布拉加', 'BRA'),
    'Mjällby': ('米亚尔比', 'MJA'),
    'FC København': ('哥本哈根', 'KOB'),
    'Brann': ('布兰', 'BRN'),
    'Atalanta': ('亚特兰大', 'ATA'),
    'Universitatea Craiova': ('克拉约瓦大学', 'UCV'),
    'Hajduk Split': ('哈伊杜克', 'HAJ'),
    'AGF': ('奥胡斯', 'AGF'),
    'Jablonec': ('亚布洛内茨', 'JAB'),
    'FK Crvena Zvezda': ('贝尔格莱德红星', 'CZV'),
    'Nordsjælland': ('北西兰', 'NOR'),
    'Egnatia': ('埃格纳蒂亚', 'EGN'),
    'Gent': ('根特', 'GEN'),
    'Kairat Almaty': ('阿拉木图凯拉特', 'KAI'),
    'Iberia 1999': ('伊比利亚1999', 'IBE'),
    'FC Midtjylland': ('中日德兰', 'MID'),
    'Borac Banja Luka': ('巴尼亚卢卡博拉茨', 'BOR'),
    'Riga FC': ('里加', 'RIG'),
    "Inter Club d'Escaldes": ('埃斯卡尔德斯国际', 'INT'),
    'Lincoln Red Imps FC': ('林肯红魔', 'LIN'),
    'Thun': ('图恩', 'THU'),
    'FK Kauno Žalgiris': ('考纳斯萨尔基里斯', 'KZU'),
    'CSKA Sofia': ('索非亚中央陆军', 'CSK'),
    'Heart of Midlothian': ('哈茨', 'HEA'),
    'Getafe': ('赫塔费', 'GET'),
    'Pafos FC': ('帕福斯', 'PAF'),
    'KuPS': ('库普斯', 'KUP'),
}


def domestic_zones(n):
    return [
        {'tier': 'ucl', 'from': 1, 'to': 4, 'short': '前四', 'label': '欧冠区（前四）'},
        {'tier': 'euro', 'from': 5, 'to': 6, 'short': '5–6', 'label': '欧战区（5–6）'},
        {'tier': 'rel', 'from': max(7, n - 2), 'to': n, 'short': '末 3', 'label': '降级/附加赛区（末 3）'},
    ]


UCL_ZONES = [
    {'tier': 'ucl', 'from': 1, 'to': 8, 'short': '前 8', 'label': '直通 16 强（前 8）'},
    {'tier': 'euro', 'from': 9, 'to': 24, 'short': '9–24', 'label': '附加赛区（9–24）'},
    {'tier': 'rel', 'from': 25, 'to': 36, 'short': '25–36', 'label': '出局区（25–36）'},
]

UEL_ZONES = [
    {'tier': 'euro', 'from': 1, 'to': 8, 'short': '前 8', 'label': '直通 16 强（前 8）'},
    {'tier': 'ucl', 'from': 9, 'to': 24, 'short': '9–24', 'label': '附加赛区（9–24）'},
    {'tier': 'rel', 'from': 25, 'to': 36, 'short': '25–36', 'label': '出局区（25–36）'},
]

UECL_ZONES = [
    {'tier': 'euro', 'from': 1, 'to': 8, 'short': '前 8', 'label': '直通 16 强（前 8）'},
    {'tier': 'ucl', 'from': 9, 'to': 24, 'short': '9–24', 'label': '附加赛区（9–24）'},
    {'tier': 'rel', 'from': 25, 'to': 36, 'short': '25–36', 'label': '出局区（25–36）'},
]


def parse_date(value):
    value = (value or '').strip()
    for fmt in ('%d/%m/%Y', '%d/%m/%y'):
        try:
            return dt.datetime.strptime(value, fmt).date()
        except ValueError:
            continue
    raise ValueError(f'Unrecognised date: {value!r}')


def parse_float(value):
    value = (value or '').strip()
    if not value:
        return None
    try:
        return round(float(value), 3)
    except ValueError:
        return None


def prepare_squad(squad):
    """Annotate players with a transparent key-player flag and rebuild injuries."""
    players = squad.get('players') or []
    ordered = sorted(
        players,
        key=lambda p: (-float(p.get('marketValue') or 0), p.get('name') or ''),
    )
    for index, player in enumerate(ordered, 1):
        value = float(player.get('marketValue') or 0)
        is_key = value > 0 and (index <= 3 or value >= 30_000_000)
        player['key'] = bool(is_key)
        if is_key:
            if index <= 3 and value >= 30_000_000:
                player['keyReason'] = f'队内身价第 {index} · €{value / 1_000_000:.1f}m'
            elif index <= 3:
                player['keyReason'] = f'队内身价第 {index}'
            else:
                player['keyReason'] = f'身价 €{value / 1_000_000:.1f}m'
        else:
            player['keyReason'] = ''
    # Rebuild from the same player objects so the flag is present everywhere.
    squad['injuries'] = [p for p in players if p.get('status')]
    squad['keyInjuries'] = sum(1 for p in squad['injuries'] if p.get('key'))
    total_value = sum(float(p.get('marketValue') or 0) for p in players)
    weighted_value = 0.0
    by_position = {'GK': 0, 'DF': 0, 'MF': 0, 'FW': 0}
    season_ending_count = 0
    for player in squad['injuries']:
        status = player.get('statusZh') or player.get('status') or ''
        player['seasonEnding'] = '赛季报销' in status
        player['longTerm'] = False
        if player['seasonEnding']:
            season_ending_count += 1
        if player.get('suspension'):
            weight = 1.0
        elif '出战存疑' in status:
            weight = 0.5
        elif '恢复训练' in status:
            weight = 0.25
        else:
            weight = 1.0
        weighted_value += float(player.get('marketValue') or 0) * weight
        pos = player.get('position') or ''
        if pos in by_position:
            by_position[pos] += 1
    pct = (weighted_value / total_value * 100) if total_value else 0
    key_count = squad['keyInjuries']
    if pct >= 25 or key_count >= 3:
        level, label = 'high', '高'
    elif pct >= 12 or key_count >= 2:
        level, label = 'medium', '中'
    else:
        level, label = 'low', '低'
    squad['injuryImpact'] = {
        'level': level,
        'label': label,
        'pct': round(pct, 1),
        'weightedValue': round(weighted_value),
        'totalValue': round(total_value),
        'keyCount': key_count,
        'count': len(squad['injuries']),
        'excludedCount': 0,
        'seasonEndingCount': season_ending_count,
        'byPosition': by_position,
        'method': '缺阵身价加权 / 阵容总身价（含全部伤停）',
    }
    return squad


def main():
    out_leagues = []
    total_matches = 0
    all_dates = []
    missing_xg = 0
    half_time_matches = 0
    players_path = os.path.join(RAW_DIR, 'players.json')
    player_data = {'leagues': {}}
    if os.path.exists(players_path):
        with open(players_path, encoding='utf-8') as fh:
            player_data = json.load(fh)
    squads_path = os.path.join(RAW_DIR, 'squads.json')
    squad_data = {'teams': {}}
    if os.path.exists(squads_path):
        with open(squads_path, encoding='utf-8') as fh:
            squad_data = json.load(fh)
    names_path = os.path.join(RAW_DIR, 'player_names_zh.json')
    name_map = {}
    name_source = 'MyMemory'
    if os.path.exists(names_path):
        with open(names_path, encoding='utf-8') as fh:
            name_payload = json.load(fh)
            name_map = name_payload.get('names') or {}
            name_source = name_payload.get('source') or 'MyMemory'
    coaches_path = os.path.join(RAW_DIR, 'coaches.json')
    coach_data = {'teams': {}}
    if os.path.exists(coaches_path):
        with open(coaches_path, encoding='utf-8') as fh:
            coach_data = json.load(fh)
    coach_map = coach_data.get('teams') or {}
    coach_names_path = os.path.join(RAW_DIR, 'coach_names_zh.json')
    coach_names = {}
    if os.path.exists(coach_names_path):
        with open(coach_names_path, encoding='utf-8') as fh:
            coach_names = json.load(fh).get('names') or {}
    for coach in coach_map.values():
        coach['nameZh'] = coach_names.get(coach.get('name') or '', '')
    pl_recent = {}

    for lid, name, name_en, country, color in LEAGUES:
        path = os.path.join(RAW_DIR, f'{lid}.csv')
        if not os.path.exists(path):
            raise SystemExit(f'Missing raw file: {path} (run python src/fetch_data.py)')

        with open(path, encoding='utf-8-sig', newline='') as fh:
            rows = list(csv.DictReader(fh))
        if not rows:
            raise SystemExit(f'No rows in {path}')

        records = []
        for row in rows:
            home_en = row['HomeTeam'].strip()
            away_en = row['AwayTeam'].strip()
            if home_en not in CN or away_en not in CN:
                raise SystemExit(f'Unmapped club in {lid}: {home_en!r} / {away_en!r}')
            date = parse_date(row['Date'])
            hg = int(row['FTHG'])
            ag = int(row['FTAG'])
            hthg = int(row['HTHG']) if (row.get('HTHG') or '').strip() else None
            htag = int(row['HTAG']) if (row.get('HTAG') or '').strip() else None
            hxg = parse_float(row.get('HxG'))
            axg = parse_float(row.get('AxG'))
            if hxg is None or axg is None:
                missing_xg += 1
            records.append({
                'date': date.isoformat(),
                'home': home_en,
                'away': away_en,
                'hg': hg,
                'ag': ag,
                'hthg': hthg,
                'htag': htag,
                'hxg': hxg,
                'axg': axg,
            })

        records.sort(key=lambda r: (r['date'], r['home'], r['away']))
        if lid == 'PL':
            recent_path = os.path.join(RAW_DIR, 'pl_recent.json')
            if os.path.exists(recent_path):
                with open(recent_path, encoding='utf-8') as fh:
                    pl_recent = json.load(fh)
                seen = {(r['date'], r['home'], r['away']) for r in records}
                added = 0
                for m in pl_recent.get('matches') or []:
                    key = (m['date'], m['home'], m['away'])
                    if key in seen:
                        continue
                    if m['home'] not in CN or m['away'] not in CN:
                        continue
                    if m.get('hxg') is None or m.get('axg') is None:
                        missing_xg += 1
                    records.append({
                        'date': m['date'],
                        'home': m['home'],
                        'away': m['away'],
                        'hg': m['hg'],
                        'ag': m['ag'],
                        'hthg': None,
                        'htag': None,
                        'hxg': m.get('hxg'),
                        'axg': m.get('axg'),
                    })
                    added += 1
                records.sort(key=lambda r: (r['date'], r['home'], r['away']))
                print(f'PL: +{added} recent FotMob matches (CSV lag fallback)')
        team_names = sorted({r['home'] for r in records} | {r['away'] for r in records})
        expected = 18 if lid in ('BL1', 'FL1') else 20
        if len(team_names) != expected:
            raise SystemExit(f'{lid}: expected {expected} teams, found {len(team_names)}')

        teams = []
        for en in team_names:
            zh, code = CN[en]
            team = {'id': code.lower(), 'name': zh, 'en': en, 'code': code}
            squad = (squad_data.get('teams') or {}).get(code)
            if squad:
                for player in squad.get('players') or []:
                    translated = name_map.get(player.get('name') or '')
                    player['nameZh'] = translated.get('zh', '') if isinstance(translated, dict) else ''
                team['squad'] = prepare_squad(squad)
                coach = coach_map.get(str(squad.get('fotmobId')))
                if coach:
                    team['coach'] = coach
            teams.append(team)
        photo_lookup = {}
        for team in teams:
            for squad_player in (team.get('squad') or {}).get('players') or []:
                key = player_name_key(squad_player.get('name'))
                if key and squad_player.get('id') is not None:
                    photo_lookup.setdefault(key, str(squad_player.get('id')))
        idx = {t['en']: i for i, t in enumerate(teams)}

        matches = []
        for r in records:
            matches.append([
                r['date'],
                idx[r['home']],
                idx[r['away']],
                r['hg'],
                r['ag'],
                r['hxg'],
                r['axg'],
                r.get('hthg'),
                r.get('htag'),
            ])
            if r.get('hthg') is not None and r.get('htag') is not None:
                half_time_matches += 1

        counts = {i: 0 for i in range(len(teams))}
        for _, h, a, *_ in matches:
            counts[h] += 1
            counts[a] += 1
        print(f'{lid}: {len(teams)} teams, {len(matches)} matches, games/team {min(counts.values())}-{max(counts.values())}')

        all_dates.extend(r['date'] for r in records)
        total_matches += len(matches)
        league_players = player_data.get('leagues', {}).get(lid) or {'goals': [], 'assists': []}
        for group in ('goals', 'assists'):
            for player in league_players.get(group, []):
                player['teamZh'] = PLAYER_TEAM_ZH.get(player.get('team', ''), player.get('team', ''))
                translated = name_map.get(player.get('name') or '')
                player['nameZh'] = translated.get('zh', '') if isinstance(translated, dict) else ''
                alias = PLAYER_PHOTO_ALIASES.get(player.get('name'), player.get('name'))
                photo_id = photo_lookup.get(player_name_key(alias))
                if photo_id:
                    player['fotmobId'] = photo_id
                    player['photo'] = f'https://images.fotmob.com/image_resources/playerimages/{photo_id}.png'
        out_leagues.append({
            'id': lid,
            'name': name,
            'nameEn': name_en,
            'country': country,
            'color': color,
            'format': 'league',
            'hasSquads': True,
            'zones': domestic_zones(len(teams)),
            'teams': teams,
            'matches': matches,
            'players': league_players,
        })

    # UEFA Champions League 2026/27 league phase (FotMob, 36 teams / 8 rounds).
    ucl_path = os.path.join(RAW_DIR, 'ucl.json')
    ucl_data = {}
    if os.path.exists(ucl_path):
        with open(ucl_path, encoding='utf-8') as fh:
            ucl_data = json.load(fh)
        ucl_teams = []
        for row in ucl_data.get('table') or []:
            en = row['name']
            if en not in UCL_CN:
                raise SystemExit(f'UCL: unmapped club {en!r}')
            zh, code = UCL_CN[en]
            ucl_teams.append({
                'id': code.lower(),
                'name': zh,
                'en': en,
                'code': code,
                'uclId': row.get('id'),
                'coach': coach_map.get(str(row.get('id'))) or None,
            })
        ucl_idx = {t['en']: i for i, t in enumerate(ucl_teams)}
        ucl_matches = []
        for m in ucl_data.get('matches') or []:
            if m['home'] not in ucl_idx or m['away'] not in ucl_idx:
                raise SystemExit(f"UCL: unmapped match {m['home']} / {m['away']}")
            if m.get('hxg') is None or m.get('axg') is None:
                missing_xg += 1
            ucl_matches.append([
                m['date'],
                ucl_idx[m['home']],
                ucl_idx[m['away']],
                m['hg'],
                m['ag'],
                m.get('hxg'),
                m.get('axg'),
            ])
        if len(ucl_teams) != 36:
            raise SystemExit(f'UCL: expected 36 teams, found {len(ucl_teams)}')
        counts = {i: 0 for i in range(len(ucl_teams))}
        for _, h, a, *_ in ucl_matches:
            counts[h] += 1
            counts[a] += 1
        print(f"UCL: {len(ucl_teams)} teams, {len(ucl_matches)} matches, games/team {min(counts.values())}-{max(counts.values())}")
        all_dates.extend(m[0] for m in ucl_matches)
        total_matches += len(ucl_matches)
        out_leagues.append({
            'id': 'UCL',
            'name': '欧冠',
            'nameEn': 'UEFA Champions League',
            'country': '欧洲',
            'color': '#f59e0b',
            'format': 'ucl',
            'hasSquads': False,
            'zones': UCL_ZONES,
            'teams': ucl_teams,
            'matches': ucl_matches,
            'players': {'goals': [], 'assists': []},
            'tableAsOf': ucl_data.get('asOf', ''),
        })

    # UEFA Europa League 2026/27 league phase (FotMob, 36 teams / 8 rounds).
    uel_path = os.path.join(RAW_DIR, 'uel.json')
    uel_data = {}
    if os.path.exists(uel_path):
        with open(uel_path, encoding='utf-8') as fh:
            uel_data = json.load(fh)
        uel_teams = []
        for row in uel_data.get('table') or []:
            en = row['name']
            if en not in UEL_CN:
                raise SystemExit(f'UEL: unmapped club {en!r}')
            zh, code = UEL_CN[en]
            uel_teams.append({
                'id': code.lower(),
                'name': zh,
                'en': en,
                'code': code,
                'uclId': row.get('id'),
                'coach': coach_map.get(str(row.get('id'))) or None,
            })
        uel_idx = {t['en']: i for i, t in enumerate(uel_teams)}
        uel_matches = []
        for m in uel_data.get('matches') or []:
            if m['home'] not in uel_idx or m['away'] not in uel_idx:
                raise SystemExit(f"UEL: unmapped match {m['home']} / {m['away']}")
            if m.get('hxg') is None or m.get('axg') is None:
                missing_xg += 1
            uel_matches.append([
                m['date'],
                uel_idx[m['home']],
                uel_idx[m['away']],
                m['hg'],
                m['ag'],
                m.get('hxg'),
                m.get('axg'),
            ])
        if len(uel_teams) != 36:
            raise SystemExit(f'UEL: expected 36 teams, found {len(uel_teams)}')
        uel_counts = {i: 0 for i in range(len(uel_teams))}
        for _, h, a, *_ in uel_matches:
            uel_counts[h] += 1
            uel_counts[a] += 1
        print(f"UEL: {len(uel_teams)} teams, {len(uel_matches)} matches, games/team {min(uel_counts.values())}-{max(uel_counts.values())}")
        all_dates.extend(m[0] for m in uel_matches)
        total_matches += len(uel_matches)
        out_leagues.append({
            'id': 'UEL',
            'name': '欧联',
            'nameEn': 'UEFA Europa League',
            'country': '欧洲',
            'color': '#22d3ee',
            'format': 'ucl',
            'hasSquads': False,
            'zones': UEL_ZONES,
            'teams': uel_teams,
            'matches': uel_matches,
            'players': {'goals': [], 'assists': []},
            'tableAsOf': uel_data.get('asOf', ''),
        })

    # UEFA Conference League 2026/27 league phase (FotMob, 36 teams / 6 rounds).
    uecl_path = os.path.join(RAW_DIR, 'uecl.json')
    uecl_data = {}
    if os.path.exists(uecl_path):
        with open(uecl_path, encoding='utf-8') as fh:
            uecl_data = json.load(fh)
        uecl_teams = []
        for row in uecl_data.get('table') or []:
            en = row['name']
            if en not in UECL_CN:
                raise SystemExit(f'UECL: unmapped club {en!r}')
            zh, code = UECL_CN[en]
            uecl_teams.append({
                'id': code.lower(),
                'name': zh,
                'en': en,
                'code': code,
                'uclId': row.get('id'),
                'coach': coach_map.get(str(row.get('id'))) or None,
            })
        uecl_idx = {t['en']: i for i, t in enumerate(uecl_teams)}
        uecl_matches = []
        for m in uecl_data.get('matches') or []:
            if m['home'] not in uecl_idx or m['away'] not in uecl_idx:
                raise SystemExit(f"UECL: unmapped match {m['home']} / {m['away']}")
            if m.get('hxg') is None or m.get('axg') is None:
                missing_xg += 1
            uecl_matches.append([
                m['date'],
                uecl_idx[m['home']],
                uecl_idx[m['away']],
                m['hg'],
                m['ag'],
                m.get('hxg'),
                m.get('axg'),
            ])
        if len(uecl_teams) != 36:
            raise SystemExit(f'UECL: expected 36 teams, found {len(uecl_teams)}')
        uecl_counts = {i: 0 for i in range(len(uecl_teams))}
        for _, h, a, *_ in uecl_matches:
            uecl_counts[h] += 1
            uecl_counts[a] += 1
        print(f"UECL: {len(uecl_teams)} teams, {len(uecl_matches)} matches, games/team {min(uecl_counts.values())}-{max(uecl_counts.values())}")
        all_dates.extend(m[0] for m in uecl_matches)
        total_matches += len(uecl_matches)
        out_leagues.append({
            'id': 'UECL',
            'name': '欧协联',
            'nameEn': 'UEFA Conference League',
            'country': '欧洲',
            'color': '#a3e635',
            'format': 'ucl',
            'hasSquads': False,
            'zones': UECL_ZONES,
            'teams': uecl_teams,
            'matches': uecl_matches,
            'players': {'goals': [], 'assists': []},
            'tableAsOf': uecl_data.get('asOf', ''),
        })

    fixtures_path = os.path.join(RAW_DIR, 'fixtures.json')
    fixture_data = {
        'source': 'ESPN',
        'sourceUrl': 'https://www.espn.com/soccer/',
        'matches': [],
    }
    if os.path.exists(fixtures_path):
        with open(fixtures_path, encoding='utf-8') as fh:
            fixture_data = json.load(fh)

    as_of = max(all_dates) if all_dates else ''
    bundle = {
        'meta': {
            'season': SEASON,
            'title': '五大联赛 + 欧冠 + 欧联 + 欧协联球队数据分析',
            'generatedAt': '2026-12-01',
            'asOf': as_of,
            'status': '进行中',
            'complete': False,
            'source': 'football-data.co.uk',
            'sourceUrl': 'https://www.football-data.co.uk/',
            'license': 'Football-Data.co.uk · 个人使用免费',
            'teamCount': sum(len(l['teams']) for l in out_leagues),
            'matchCount': total_matches,
            'resultCount': total_matches,
            'xgMatches': total_matches - missing_xg,
            'halfTimeMatchCount': half_time_matches,
            'uclSource': ucl_data.get('source', 'FotMob'),
            'uclSourceUrl': ucl_data.get('sourceUrl', 'https://www.fotmob.com/leagues/42/overview/champions-league'),
            'uclAsOf': ucl_data.get('asOf', ''),
            'uclTeamCount': len(ucl_data.get('table') or []),
            'uclMatchCount': len(ucl_data.get('matches') or []),
            'uclXgMissing': ucl_data.get('xgMissing', 0),
            'uclFormat': '36 队联赛阶段 · 前 8 直通 16 强 · 9–24 附加赛 · 25–36 出局',
            'uelSource': uel_data.get('source', 'FotMob'),
            'uelSourceUrl': uel_data.get('sourceUrl', 'https://www.fotmob.com/leagues/73/overview/europa-league'),
            'uelAsOf': uel_data.get('asOf', ''),
            'uelTeamCount': len(uel_data.get('table') or []),
            'uelMatchCount': len(uel_data.get('matches') or []),
            'uelXgMissing': uel_data.get('xgMissing', 0),
            'uelFormat': '36 队联赛阶段 · 前 8 直通 16 强 · 9–24 附加赛 · 25–36 出局',
            'ueclSource': uecl_data.get('source', 'FotMob'),
            'ueclSourceUrl': uecl_data.get('sourceUrl', 'https://www.fotmob.com/leagues/10216/overview/conference-league'),
            'ueclAsOf': uecl_data.get('asOf', ''),
            'ueclTeamCount': len(uecl_data.get('table') or []),
            'ueclMatchCount': len(uecl_data.get('matches') or []),
            'ueclXgMissing': uecl_data.get('xgMissing', 0),
            'ueclFormat': '36 队联赛阶段 · 前 8 直通 16 强 · 9–24 附加赛 · 25–36 出局',
            'playerSource': player_data.get('source', 'ESPN'),
            'playerSourceUrl': player_data.get('sourceUrl', 'https://www.espn.com/soccer/'),
            'playerAsOf': player_data.get('asOf', as_of),
            'playerCount': sum(
                len((player_data.get('leagues', {}).get(lid) or {}).get(group, []))
                for lid, *_ in LEAGUES for group in ('goals', 'assists')
            ),
            'playerPhotoSource': 'FotMob',
            'playerPhotoCount': sum(
                1
                for league in out_leagues
                for group in ('goals', 'assists')
                for player in (league.get('players') or {}).get(group, [])
                if player.get('photo')
            ),
            'squadSource': squad_data.get('source', 'FotMob'),
            'squadSourceUrl': squad_data.get('sourceUrl', 'https://www.fotmob.com/'),
            'squadAsOf': squad_data.get('asOf', as_of),
            'squadTeamCount': len(squad_data.get('teams') or {}),
            'squadPlayerCount': sum(len(t.get('players') or []) for t in (squad_data.get('teams') or {}).values()),
            'injuryCount': sum(len(t.get('injuries') or []) for t in (squad_data.get('teams') or {}).values()),
            'keyInjuryCount': sum(
                (team.get('squad') or {}).get('keyInjuries', 0)
                for league in out_leagues for team in league['teams']
            ),
            'injuryImpactHighCount': sum(
                1
                for league in out_leagues for team in league['teams']
                if (team.get('squad') or {}).get('injuryImpact', {}).get('level') == 'high'
            ),
            'nameSource': name_source,
            'nameTranslatedCount': len(name_map),
            'coachSource': coach_data.get('source', 'FotMob'),
            'coachSourceUrl': coach_data.get('sourceUrl', 'https://www.fotmob.com/'),
            'coachAsOf': coach_data.get('asOf', ''),
            'coachCount': len(coach_map),
            'coachNameCount': len(coach_names),
            'plRecentSource': pl_recent.get('source', ''),
            'plRecentCount': len(pl_recent.get('matches') or []),
            'plRecentAsOf': pl_recent.get('asOf', ''),
            'fixturesSource': fixture_data.get('source', 'ESPN'),
            'fixturesSourceUrl': fixture_data.get('sourceUrl', 'https://www.espn.com/soccer/'),
            'fixturesAsOf': fixture_data.get('fetchedAt', ''),
            'fixturesFetchedDate': fixture_data.get('fetchedDate', ''),
            'fixturesNextRefresh': fixture_data.get('nextRefresh', ''),
            'fixturesRefreshDays': fixture_data.get('refreshDays', 3),
            'fixturesDisplayDays': fixture_data.get('displayDays', 7),
            'fixturesHorizonEnd': fixture_data.get('horizonEnd', ''),
            'fixtureCount': len(fixture_data.get('matches') or []),
            'notes': [
                f'2026/27 赛季进行中，数据截至 {as_of}。',
                '原始数据含比分、xG、射门、角球、犯规、红黄牌等；不含控球率、传球等事件数据。',
                '各队场次可能因延期/补赛而不同，积分榜为当前积分榜；同分按积分、净胜球、进球数排序。',
                '球员榜来自 ESPN 公开数据，仅统计联赛进球/助攻前 10；球员名为中文音译并保留英文原名。',
                '欧冠采用 36 队联赛阶段：前 8 直通 16 强，9–24 进入附加赛，25–36 出局；数据来自 FotMob，含赛后 xG。',
                '欧联采用 36 队联赛阶段：前 8 直通 16 强，9–24 进入附加赛，25–36 出局；数据来自 FotMob，含赛后 xG。',
                '欧协联采用 36 队联赛阶段：前 8 直通 16 强，9–24 进入附加赛，25–36 出局；数据来自 FotMob，含赛后 xG。',
                '欧冠/欧联/欧协联暂未接入球员榜与阵容/伤停；球队详情中的阵容/伤停仅适用于五大联赛球队。',
                '阵容与伤停来自 FotMob，按球队赛季阵容整理；伤停状态以数据源标注为准，可能未覆盖全部停赛。',
                '关键球员定义：队内身价前 3，或身价 ≥ 3000 万欧元（FotMob 估值）；仅用于伤停重要性提示。',
                '球员中文名为 MyMemory 机器音译，英文原名保留；个别非标准译名以原文为准。',
                '主教练数据来自 FotMob 球队页，含当前赛季胜平负/场均积分与国籍；欧冠与五大联赛共用同一教练映射。',
                '英超 CSV 尚未收录的最新场次由 FotMob 补录（含 xG）；CSV 更新后自动去重，以 CSV 为准。',
                '未来一周赛程来自 ESPN，按北京时间展示；赛程缓存每 3 天刷新一次（TTL），其余数据仍每日更新。',
                '半全场预测仅适用于五大联赛：原始 CSV 含半场比分与半场结果（705 场），欧战暂无半场历史数据；模型按各联赛半场进球占比拆分全场 λ。',
                '数据来源 football-data.co.uk，面向个人使用免费；请勿用于商业产品或自动化数据训练。',
            ],
        },
        'leagues': out_leagues,
        'fixtures': fixture_data,
    }

    os.makedirs(OUT_DIR, exist_ok=True)
    target = os.path.join(OUT_DIR, 'data.js')
    with open(target, 'w', encoding='utf-8') as fh:
        fh.write('/* Generated by src/build_data.py — source: football-data.co.uk (2026/27). */\n')
        fh.write('window.FOOTBALL_DATA = ')
        json.dump(bundle, fh, ensure_ascii=False, separators=(',', ':'))
        fh.write(';\n')

    print('\nSummary:', json.dumps({k: v for k, v in bundle['meta'].items() if k != 'notes'}, ensure_ascii=False))
    print('Matches with xG missing:', missing_xg)
    print('Output size:', os.path.getsize(target), 'bytes')


if __name__ == '__main__':
    main()
