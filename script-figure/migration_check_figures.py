#!/usr/bin/env python3
# The figures of the object Diagrams about the migration check (.doc-page/comp-mdx/diagrams/README.md), generated
# from one definition of each part, so a part drawn in several figures (or twice on one canvas) is the same:
#   migration-check-run-parts                 the basic things, one canvas, a region for each
#   migration-check-run                       the animation, built of those parts
#   migration-check-action-table-comparison   card, notes, stack, one canvas
#   migration-check-plan-document             abstract plan, document, its actions, one canvas
#   migration-check-flow                      the flow of a check, a swimlane diagram of those parts
# A figure changed by hand (the console's visual editor) is no longer what this writes: change it here.
#
#   python3 script-figure/migration_check_figures.py --out DIR            the texts written into DIR
#   python3 script-figure/migration_check_figures.py --post URL           each written as a new head of its item,
#                                                                          in place, through a dev server of this
#                                                                          doc page (http://localhost:45182)
import argparse, glob, json, os, re, sys, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OBJECT_DIR = os.path.join(ROOT, '.doc-page', 'object-frontend', 'w70pu7aog2r--Diagrams')
ITEM_ACTION = 'w70vfy80dui'
ITEM_PARTS = 'w737567my1i'
ITEM_RUN = 'w70vfy3irbg'
ITEM_PLAN = 'w73568ycu6w'
ITEM_FLOW = 'w73er1ua64r'
ITEM_CREATION = 'w70zccz7sik'          # Mermaid: how an action is made
ITEM_JUDGMENT = 'w73n6kvh971'                  # Mermaid: how a row of a table comparison is judged

# ------------------------------------------------------------------ writing yaml in flow style

BARE = re.compile(r'^[A-Za-z_/][A-Za-z0-9_/.\-]*$')
RESERVED = {'true', 'false', 'null', 'yes', 'no', 'on', 'off', 'y', 'n'}

def flow(value):
    if isinstance(value, dict):
        return '{ ' + ', '.join(f'{k}: {flow(v)}' for k, v in value.items()) + ' }' if value else '{}'
    if isinstance(value, list):
        return '[' + ', '.join(flow(v) for v in value) + ']'
    if isinstance(value, bool):
        return 'true' if value else 'false'
    if isinstance(value, (int, float)):
        return str(int(value)) if float(value).is_integer() else str(value)
    text = str(value)
    if BARE.match(text) and text.lower() not in RESERVED:
        return text
    return json.dumps(text, ensure_ascii=False)

def lines(nodes, indent='        '):
    return '\n'.join(f'{indent}- {flow(n)}' for n in nodes)

# ------------------------------------------------------------------ nodes

INK = '#262626'      # the edge of paper (plan, execution, report)
EDGE = '#525252'     # the edge of things (the tool, a database, a connection)

def handle(hid, direction, side, offset=None):
    anchor = {'side': side}
    if offset is not None and abs(offset - 0.5) > 1e-6: anchor['offset'] = round(offset, 3)
    # a figure is read, never connected to: no square where a line ends
    return {'id': hid, 'direction': direction, 'anchor': anchor, 'isMarkerHidden': True}

def rect(nid, x, y, w, h, depth, fill, stroke='none', width=2, radius=0, sides=None, text=None, size=None, handles=None, dashed=False):
    data = {'shape': 'rect', 'radius': radius, 'strokeWidth': width if stroke != 'none' else 0}
    if sides: data['sideList'] = sides
    if dashed: data['isDashed'] = True
    if text is not None:
        data['text'] = text
        if size: data['textSize'] = size
    return {'id': nid, 'renderer': {'type': 'shape'}, 'position': {'x': x, 'y': y}, 'size': {'width': w, 'height': h}, 'depth': depth,
            'style': {'fill': fill, 'stroke': stroke}, 'data': data, 'handles': handles or []}

def ellipse(nid, x, y, w, h, depth, fill, stroke, width=2):
    return {'id': nid, 'renderer': {'type': 'shape'}, 'position': {'x': x, 'y': y}, 'size': {'width': w, 'height': h}, 'depth': depth,
            'style': {'fill': fill, 'stroke': stroke}, 'data': {'shape': 'ellipse', 'strokeWidth': width}, 'handles': []}

def text(nid, x, y, words, depth, bold=False, size='s', width=None, fill=None):
    # width: the words wrap at it (no width: as wide as the words); fill: behind the words (a label standing on
    # a line cuts it)
    data = {'text': words, 'textSize': size}
    if bold: data['weight'] = 'bold'
    node = {'id': nid, 'renderer': {'type': 'text'}, 'position': {'x': x, 'y': y}, 'depth': depth, 'data': data, 'handles': []}
    if width: node['size'] = {'width': width}
    if fill: node['style'] = {'fill': fill}
    return node

def label(nid, x, y, w, h, words, depth, size='s', handles=None):
    # words centered in a box of their own, drawn with no fill and no edge
    return rect(nid, x, y, w, h, depth, 'none', text=words, size=size, handles=handles)

def caption(nid, x, y, w, words):
    return label(nid, x, y, w, 20, words, 9)

def region(nid, x, y, w, h, name):
    return {'id': nid, 'renderer': {'type': 'scene-box'}, 'position': {'x': x, 'y': y}, 'size': {'width': w, 'height': h}, 'data': {'name': name}}

def point(nid, x, y, side, direction='in'):
    # where a line ends or starts with no thing of its own there (a point of a lifeline, the edge of a part
    # inside an embedded one): a box of 12 drawn as nothing, its handle at (x, y), on the side named
    # a line ends at the outer side of its handle's box (12 across), not at its middle: the handle stands
    # HANDLE_REACH inside, so the line reaches (x, y) itself
    r = HANDLE_REACH
    position = {'left': (x + r, y - 6), 'right': (x - 12 - r, y - 6), 'top': (x - 6, y + r), 'bottom': (x - 6, y - 12 - r)}[side]
    return rect(nid, *position, 12, 12, 30, 'none', handles=[handle(side, direction, side)])

HANDLE_REACH = 0        # a handle without its square takes no room: a line reaches the point itself

def line(lid, source, target, words=None, **extra):
    # source, target: (node, handle)
    one = {'id': lid, 'source': {'nodeId': source[0], 'handleId': source[1]}, 'target': {'nodeId': target[0], 'handleId': target[1]}}
    if words: one['label'] = {'text': words}
    one.update(extra)
    return one

# the width of words of size s on the canvas (text nodes): measured in the page where a curve leaves them
# (script-figure: measured with Playwright, the box of the words over the zoom); others estimated from
# those: a full-width letter 10.05, another 4.9
WORD_W = {'移行元テーブル': 70.3, '移行先テーブル': 70.3, '全件': 20.1, 'キー：列 A → 列 A′': 89.7, '比べ方': 30.1,
          '同じ値': 30.1, '日付として': 50.2, '同じレコード': 60.3, '対応表で変換': 60.3,
          'ルックアップ：ID が同じ／名前が同じ／参照先の別のキーが同じ': 295.4, '一致': 20.1, '列 B：2024-01-01 ／ 2024-01-02': 171.4, 'キー「A-102」の行がない': 121.5, 'キー「A-210」の行が 2 つ': 124.4, 'キーが空': 40.2}

def words_w(words, bold=False):
    if words in WORD_W:
        return WORD_W[words]
    width = sum(10.05 if ord(c) >= 0x2000 else 4.9 for c in words)
    return width * (1.04 if bold else 1)

def words_end(x, words, bold=False):
    # where the words of a text node at x end (its padding 6, then the words), a little more for a font
    # that draws them wider than the one they were measured in
    return x + 6 + words_w(words, bold) * 1.03

WORDS_GAP = 10          # a curve leaves this far after the words it explains

def bracket(nid, x, top, bottom, depth=6):
    # a bracket closing several lines at their right: a curve leaves its middle (12 wide: a shape is 12 at least)
    return rect(nid, x, top, 12, bottom - top, depth, 'none', '#737373', width=2, radius=0, sides=['top', 'right', 'bottom'])

PLAIN = {'markerEnd': 'none'}                         # a line joining two things, no way along it
EXPORT_STYLE = {'stroke': INK, 'strokeWidth': 1.5}    # a report written from an execution

CONNECTION_DEFAULT = '''      defaults:
        connection:
          renderer: { type: smoothstep }
          style: { stroke: "#737373", strokeWidth: 1.5 }
          markerEnd: arrowClosed'''

# ------------------------------------------------------------------ the parts of a check run

# the plan: a sheet of paper, its title and light lines (what it says); its foot goes into the place on
# top of the tool
PLAN_W, PLAN_H = 100, 128

def plan_part(p, x, y, depth=20, handles=None):
    return [
        # square corners: in the place of the tool its edges lie on the walls, and a rounded corner would
        # leave a speck of the ground between them
        rect(f'{p}-body', x, y, PLAN_W, PLAN_H, depth, '#ffffff', INK, handles=handles),
        text(f'{p}-title', x + 8, y + 8, '検証計画', depth + 2, bold=True),
        rect(f'{p}-line1', x + 14, y + 36, 72, 12, depth + 2, '#dcdcdc', radius=3),
        rect(f'{p}-line2', x + 14, y + 54, 56, 12, depth + 2, '#dcdcdc', radius=3),
        rect(f'{p}-line3', x + 14, y + 72, 66, 12, depth + 2, '#dcdcdc', radius=3),
        rect(f'{p}-line4', x + 14, y + 90, 44, 12, depth + 2, '#dcdcdc', radius=3),
    ]

def plan_ids(p):
    return [f'{p}-{k}' for k in ('body', 'title', 'line1', 'line2', 'line3', 'line4')]

# a connection to a database (or a pool of them), DB接続: a small block, plugged into the side of the
# tool; which database it reaches is said by its line, not by its name
CONN_W, CONN_H = 64, 40          # a region is 40 high at least; wide enough for a line seen through it, either side of its word
CONN_WORDS = 'DB接続'

def conn_part(p, x, y, depth=20, handles=None, is_through=False):
    # square corners, as the plan's: in a place its edges lie on the place's. is_through: a line goes
    # through it (a request on its way to a database): its word stands apart, over the line, on a ground
    # of its own as small as the word, so the line is seen entering and leaving the block
    if not is_through:
        return [rect(p, x, y, CONN_W, CONN_H, depth, '#ffffff', EDGE, text=CONN_WORDS, size='s', handles=handles)]
    return [rect(p, x, y, CONN_W, CONN_H, depth, '#ffffff', EDGE, handles=handles),
            rect(f'{p}-words', x + (CONN_W - CONN_WORD_W) / 2, y + (CONN_H - 16) / 2, CONN_WORD_W, 16, depth + 30, '#ffffff', text=CONN_WORDS, size='s')]

CONN_WORD_W = 48        # the ground of the word of a connection a line goes through: the word and a little

LINE_OVER = 40          # the depth of a line drawn over the things it goes through (under the words of a connection)

# a database: the framework's cylinder (card-database), drawn as one path, its edge as thick as it is
# drawn at any zoom (a cylinder put together of ellipses and a box showed its joins: an ellipse's edge
# keeps its width on the screen, a box's grows with the zoom); low, without its rings, grey
DB_W, DB_H = 120, 76
DB_FOOT = DB_H

def database_part(p, x, y, words, depth=10, handles=None):
    return [{'id': p, 'renderer': {'type': 'card-database'}, 'position': {'x': x, 'y': y}, 'size': {'width': DB_W, 'height': DB_H}, 'depth': depth,
             'style': {'fill': '#e5e5e5', 'stroke': EDGE}, 'data': {'title': words, 'isBandHidden': True}, 'handles': handles or []}]

# an execution (検証実行): its title and what state it is in, in words (the user, 2026-12-03: never a
# skeleton): made and not run, running, run with some rows failing, run with none failing
EXEC_W, EXEC_H = PLAN_W, 112          # as wide as the plan: the two stand one over the other in the tool
EXEC_WORDS = {'new': ['未実行'], 'run': ['実行中'], 'fail': ['実行済み', '一部が不合格'], 'pass': ['実行済み', 'すべて合格']}

def exec_part(p, x, y, state='fail', depth=20, handles=None):
    nodes = [
        rect(f'{p}-body', x, y, EXEC_W, EXEC_H, depth, '#ffffff', INK, handles=handles),
        text(f'{p}-title', x + 8, y + 8, '検証実行', depth + 1, bold=True),
        # what it holds, as light lines (as the plan's), then what it came to, in words at the left of the lines
        rect(f'{p}-line1', x + 14, y + 34, 66, 12, depth + 1, '#dcdcdc', radius=3),
        rect(f'{p}-line2', x + 14, y + 52, 48, 12, depth + 1, '#dcdcdc', radius=3),
    ]
    for index, words in enumerate(EXEC_WORDS[state]):
        nodes.append(text(f'{p}-state{index + 1}', x + 8, y + 70 + 19 * index, words, depth + 1))
    return nodes

def exec_ids(p, state):
    return [f'{p}-body', f'{p}-title', f'{p}-line1', f'{p}-line2'] + [f'{p}-state{index + 1}' for index in range(len(EXEC_WORDS[state]))]

# the result of a row, in a report (一致 light, 差異 grey, 欠落 black)
RESULT_FILL = {'一致': '#e5e5e5', '差異': '#a3a3a3', '欠落': '#404040'}
RESULT_OF = {'fail': ['一致', '一致', '差異', '欠落'], 'pass': ['一致'] * 4}

# the report: an Excel workbook written from an execution. A sheet as Excel draws it (the letters of
# the columns, the numbers of the rows, a grid; a kind tag xlsx), the result of each row in its last column
REPORT_W, REPORT_H = 140, 116
GRID = '#d4d4d4'

def report_part(p, x, y, depth=4, result='fail', handles=None):
    gx, gy = x + 10, y + 34                       # the sheet: 120 wide, a head of 14 and 4 rows of 14
    head, row, num = 14, 14, 14
    col = [gx + 1 + num, gx + 1 + num + 34, gx + 1 + num + 68]
    nodes = [
        rect(f'{p}-body', x, y, REPORT_W, REPORT_H, depth, '#ffffff', INK, radius=4, handles=handles),
        text(f'{p}-title', x + 8, y + 8, '検証レポート', depth + 1, bold=True),
        rect(f'{p}-kind', x + REPORT_W - 40, y + 9, 32, 16, depth + 1, '#e5e5e5', radius=2, text='xlsx', size='s'),
        rect(f'{p}-sheet', gx, gy, 120, head + 4 * row, depth + 1, '#ffffff', '#a3a3a3', width=1),
        rect(f'{p}-numbers', gx + 1, gy + 1, num, head + 4 * row - 2, depth + 2, '#f0f0f0', '#a3a3a3', width=1, sides=['right']),
        rect(f'{p}-letters', gx + 1, gy + 1, 118, head - 1, depth + 3, '#f0f0f0', '#a3a3a3', width=1, sides=['bottom']),
    ]
    for index in (1, 2):
        nodes.append(rect(f'{p}-col{index}', col[index], gy + 1, 12, head + 4 * row - 2, depth + 2, 'none', GRID, width=1, sides=['left']))
    for index in (1, 2, 3):
        nodes.append(rect(f'{p}-row{index}', col[0], gy + head + row * index, 104, 12, depth + 2, 'none', GRID, width=1, sides=['top']))
    for index, letter in enumerate('ABC'):
        nodes.append(text(f'{p}-letter{index}', col[index] + 17 - 9.5, gy - 2, letter, depth + 4))
    for index, kind in enumerate(RESULT_OF[result]):
        top = gy + head + row * index
        nodes.append(text(f'{p}-number{index}', gx + 1 + num / 2 - 9.5, top - 2, str(index + 1), depth + 4))
        nodes.append(rect(f'{p}-result{index}', col[2] + 1, top + 1, 34, 12, depth + 3, RESULT_FILL[kind]))
    return nodes

def report_ids(p):
    return ([f'{p}-{k}' for k in ('body', 'title', 'kind', 'sheet', 'numbers', 'letters', 'col1', 'col2', 'row1', 'row2', 'row3')]
            + [f'{p}-letter{i}' for i in range(3)] + [f'{p}-number{i}' for i in range(4)] + [f'{p}-result{i}' for i in range(4)])

def legend_part(p, x, y):
    nodes = []
    for index, (kind, fill) in enumerate(RESULT_FILL.items()):
        nodes.append(rect(f'{p}-{index}', x, y + 22 * index + 3, 14, 14, 2, fill, radius=3))
        nodes.append(text(f'{p}-{index}-words', x + 18, y + 22 * index, kind, 2))
    return nodes

# the tool (移行検証ツール): a frame with rounded corners, its name at its top, and a place inside for each
# thing it holds (the user's sketch, 2026-12-03): the plan at the top left, its execution under it, the
# two DB connections at the right. A place with nothing in it is a dashed block of the size of what goes
# there; a thing in it lies exactly on it (its edges on the block's). While an execution runs, its API
# requests leave it, go through the connections and out of the tool to the databases
TOOL_PAD, TOOL_HEAD, TOOL_R = 18, 30, 10
TOOL_W = TOOL_PAD + EXEC_W + 120 + CONN_W + TOOL_PAD
TOOL_H = TOOL_HEAD + PLAN_H + 18 + EXEC_H + TOOL_PAD
TOOL_LINE = '#737373'
SLOT_LINE = '#8a8a8a'                             # an empty place: dashed, 2px, dashes of 7
SLOT_DASH = 7

def tool_place(x, y):
    # where each thing stands in the tool at (x, y)
    conn_x = x + TOOL_W - TOOL_PAD - CONN_W
    conn1_y = y + TOOL_HEAD + 16
    return {
        'plan': (x + TOOL_PAD, y + TOOL_HEAD, PLAN_W, PLAN_H),
        'exec': (x + TOOL_PAD, y + TOOL_HEAD + PLAN_H + 18, EXEC_W, EXEC_H),
        'conn1': (conn_x, conn1_y, CONN_W, CONN_H),
        'conn2': (conn_x, conn1_y + CONN_H + 28, CONN_W, CONN_H),
    }

# the requests leave the execution as one line, from just right of the last letter of its title (検証実行),
# out of its right side to a fork beyond it, where they part, a curve to each connection
API_START = (8 + 6 + 4 * 11 + 6, 17)              # from its top left: its title's padding, four letters, a little
API_FORK = 22                                     # how far right of the execution the line parts
API_LINE = {**PLAIN, 'renderer': {'type': 'bezier'}, 'depth': LINE_OVER}   # a curve each, drawn over what it goes through

def api_points(p, exec_xy, conn_xy_list):
    # where the requests of an execution start (inside it) and where they leave the connections (their
    # right edge): through each connection, its word over the line
    ex, ey = exec_xy
    start_y, fork_x = ey + API_START[1], ex + EXEC_W + API_FORK
    nodes = [
        point(f'{p}-start', ex + API_START[0], start_y, 'right', 'out'),
        point(f'{p}-fork-in', fork_x, start_y, 'left'),
        point(f'{p}-fork', fork_x, start_y, 'right', 'out'),
    ]
    lines_ = [line(f'{p}-trunk', (f'{p}-start', 'right'), (f'{p}-fork-in', 'left'), **{**API_LINE, 'renderer': {'type': 'straight'}})]
    ends = []
    for index, (cx, cy) in enumerate(conn_xy_list):
        n, mid = index + 1, cy + CONN_H / 2
        # from the fork a curve to the left edge of the connection, level there; then straight through
        # the connection (under its word) to its right edge, where it leaves
        nodes += [
            point(f'{p}-arrive{n}', cx, mid, 'left'),
            point(f'{p}-enter{n}', cx, mid, 'right', 'out'),
            point(f'{p}-exit{n}', cx + CONN_W, mid, 'left'),
        ]
        lines_ += [
            line(f'{p}-api{n}', (f'{p}-fork', 'right'), (f'{p}-arrive{n}', 'left'), **API_LINE),
            line(f'{p}-through{n}', (f'{p}-enter{n}', 'right'), (f'{p}-exit{n}', 'left'), **{**API_LINE, 'renderer': {'type': 'straight'}}),
        ]
        ends.append((cx + CONN_W, mid))
    return nodes, lines_, ends

def tool_part(p, x, y, has_plan=False, has_conn=False, exec_state=None, is_api=False, depth=10):
    # the tool and what it holds; answers its nodes and its lines (an execution's requests to its connections)
    place = tool_place(x, y)
    nodes = [
        rect(f'{p}-frame', x, y, TOOL_W, TOOL_H, depth, 'none', TOOL_LINE, radius=TOOL_R),
        text(f'{p}-name', x + TOOL_PAD - 6, y + 6, '移行検証ツール', depth + 1, bold=True),
    ]
    for key in ('plan', 'exec', 'conn1', 'conn2'):
        slot = rect(f'{p}-slot-{key}', *place[key], depth + 1, 'none', SLOT_LINE, width=2, dashed=True)
        slot['data']['dashLength'] = SLOT_DASH
        nodes.append(slot)
    if has_plan:
        nodes += plan_part(f'{p}-plan', *place['plan'][:2], depth=depth + 5)
    if has_conn:
        for key in ('conn1', 'conn2'):
            nodes += conn_part(f'{p}-{key}', *place[key][:2], depth=depth + 5, is_through=is_api)
    lines_ = []
    if exec_state:
        nodes += exec_part(f'{p}-exec', *place['exec'][:2], exec_state, depth=depth + 5)
        if is_api:
            point_list, lines_, _ = api_points(p, place['exec'][:2], [place[key][:2] for key in ('conn1', 'conn2')])
            nodes += point_list
    return nodes, lines_

# ------------------------------------------------------------------ figure: the parts

# where each part stands on the canvas of the parts, as a region: the other figures embed a part by it
# (a region's id is never the id of a node in it; a region is 40×40 at least)
TOOL_ROW, OTHER_ROW = 180, 180 + TOOL_H + 70
TOOL_STATE = {   # the tool in the states the figures show it in
    'tool': {},
    'tool-given': {'has_plan': True, 'has_conn': True},
    'tool-exec-new': {'has_plan': True, 'has_conn': True, 'exec_state': 'new'},
    'tool-exec': {'has_plan': True, 'has_conn': True, 'exec_state': 'fail', 'is_api': True},
    'tool-exec-pass': {'has_plan': True, 'has_conn': True, 'exec_state': 'pass', 'is_api': True},
}
PART_BOX = {
    'plan': (0, 0, PLAN_W, PLAN_H),
    'conn': (140, 0, CONN_W, CONN_H),
    'exec-new': (230, 0, EXEC_W, EXEC_H),
    'exec-run': (380, 0, EXEC_W, EXEC_H),
    'exec': (530, 0, EXEC_W, EXEC_H),
    'exec-pass': (680, 0, EXEC_W, EXEC_H),
    **{key: ((TOOL_W + 50) * index, TOOL_ROW, TOOL_W, TOOL_H) for index, key in enumerate(TOOL_STATE)},
    'db-source': (0, OTHER_ROW, DB_W, DB_H),
    'db-target': (150, OTHER_ROW, DB_W, DB_H),
    'report': (330, OTHER_ROW, REPORT_W, REPORT_H),
    'report-pass': (510, OTHER_ROW, REPORT_W, REPORT_H),
}
PART_NAME = {
    'plan': '検証計画', 'conn': 'DB接続', 'exec-new': '検証実行（未実行）', 'exec-run': '検証実行（実行中）', 'exec': '検証実行（一部が不合格）',
    'exec-pass': '検証実行（すべて合格）', 'tool': '移行検証ツール（空）', 'tool-given': '計画と DB接続が入ったツール',
    'tool-exec-new': '実行が作られたツール', 'tool-exec': '実行したツール（一部が不合格）', 'tool-exec-pass': '実行したツール（すべて合格）',
    'db-source': '移行元データベース', 'db-target': '移行先データベース', 'report': '検証レポート（Excel）', 'report-pass': '検証レポート（Excel、すべて合格）',
}
PART_CAPTION = {
    'plan': '検証計画', 'conn': 'DB接続（プールでも）', 'exec-new': '未実行', 'exec-run': '実行中', 'exec': '実行済み・一部が不合格', 'exec-pass': '実行済み・すべて合格',
    'tool': '空のツール：置き場所は破線', 'tool-given': '計画と DB接続が入る', 'tool-exec-new': '実行が作られる', 'tool-exec': '実行する：API リクエストが出る',
    'tool-exec-pass': 'もう一度実行して、すべて合格', 'report': '検証レポート（Excel）', 'report-pass': '失敗した行のないレポート',
}

def parts_text():
    box = PART_BOX
    nodes = plan_part('plan', *box['plan'][:2])
    nodes += conn_part('c-conn', *box['conn'][:2])
    for key, state in (('exec-new', 'new'), ('exec-run', 'run'), ('exec', 'fail'), ('exec-pass', 'pass')):
        nodes += exec_part(f'x-{key}', *box[key][:2], state)
    connections = []
    for key, option in TOOL_STATE.items():
        part_nodes, part_lines = tool_part(f't-{key}', *box[key][:2], **option)
        nodes += part_nodes
        connections += part_lines
    nodes += database_part('d-source', *box['db-source'][:2], '移行元')
    nodes += database_part('d-target', *box['db-target'][:2], '移行先')
    nodes += report_part('r-report', *box['report'][:2], result='fail')
    nodes += report_part('r-report-pass', *box['report-pass'][:2], result='pass')
    nodes += legend_part('legend', 700, OTHER_ROW + 10)
    for key, words in PART_CAPTION.items():
        x, y, w, h = box[key]
        nodes.append(caption(f'{key}-caption', x - 40, y + h + 10, w + 80, words))
    nodes.append(caption('db-caption', 0, OTHER_ROW + DB_H + 10, 270, 'データベース'))
    nodes.append(caption('legend-caption', 680, OTHER_ROW + DB_H + 10, 100, '行ごとの結果'))
    width = (TOOL_W + 50) * len(TOOL_STATE)
    boxes = [region('whole', -40, -40, width + 40, OTHER_ROW + REPORT_H + 90, 'すべて')] + [region(key, *place, PART_NAME[key]) for key, place in box.items()]
    return f'''# 移行検証の部品: 移行検証の図（実行のアニメーション、流れ）を組み立てる基本の形。1 つのキャンバスに並べ、それぞれに
# 領域（scene-box）を置く: ほかの図は mountList でこの項目を取り込み、scene-embed の box でその部品だけを埋め込む（isFrameHidden: 枠なし）。
# 形の考え方（ユーザーのスケッチ）: 移行検証ツールは角の丸い枠で、上に名前、中に置き場所がある: 左上に検証計画、その下に検証実行、
# 右に 2 つの DB接続。何もない置き場所は同じ大きさの破線のブロック、入ったものは破線にぴったり重なる。検証実行は状態を文字で
# 示す（未実行、実行中、実行済み・一部が不合格、実行済み・すべて合格）。実行すると、API リクエストの線が検証実行から DB接続を通って
# 外へ出る。検証レポート（Excel）は実行から書き出す。データベースは枠組みの円柱（card-database、1 本の線で描く）。白・黒・灰色だけ。
# 生成: script-figure/migration_check_figures.py（アニメーション migration-check-run と流れ migration-check-flow も同じ定義から）
version: 1
title: 移行検証の部品
sceneList:
  - path: /parts
    label: 部品
    title: 移行検証の部品
    diagram:
{CONNECTION_DEFAULT}
      nodes:
{lines(boxes + nodes)}
      connections:
{lines(connections)}
'''

# ------------------------------------------------------------------ figure: the run, animated

def run_text():
    tool_x, tool_y = 300, 120
    place = tool_place(tool_x, tool_y)
    # the plan waits at the left of the tool, the connections at its right; each goes to its place
    plan_wait = (tool_x - 60 - PLAN_W, place['plan'][1])
    conn_wait = [(tool_x + TOOL_W + 40, place[key][1]) for key in ('conn1', 'conn2')]
    # a database near the level of its connection, the two apart (the connections are closer than a
    # cylinder is high): the first a little higher, the second a little lower, their lines bending to them
    db_x = tool_x + TOOL_W + 200
    db_y = [place[key][1] + CONN_H / 2 - DB_H / 2 + shift for key, shift in (('conn1', -26), ('conn2', 26))]
    report_x, report_y = place['exec'][0], tool_y + TOOL_H + 60
    nodes, _ = tool_part('tool', tool_x, tool_y)
    nodes += plan_part('plan', *plan_wait, depth=20)
    for index in (0, 1):
        nodes += conn_part(f'conn{index + 1}', *conn_wait[index], depth=24, is_through=True)
    # the execution in its place, in each state it passes through (one shown at a time)
    exec_x, exec_y = place['exec'][:2]
    nodes += exec_part('ex-new', exec_x, exec_y, 'new', depth=26)
    nodes += exec_part('ex-run', exec_x, exec_y, 'run', depth=27)
    point_list, api_lines, ends = api_points('ex-run', (exec_x, exec_y), [place[key][:2] for key in ('conn1', 'conn2')])
    nodes += point_list
    for index, (x, y) in enumerate(ends):
        nodes.append(point(f'leave{index + 1}', x, y, 'right', 'out'))
    nodes += exec_part('ex-fail', exec_x, exec_y, 'fail', depth=28, handles=[handle('out', 'out', 'bottom')])
    nodes += database_part('src', db_x, db_y[0], '移行元', handles=[handle('in', 'in', 'left')])
    nodes += database_part('dst', db_x, db_y[1], '移行先', handles=[handle('in', 'in', 'left')])
    nodes += report_part('report', report_x, report_y, depth=4, handles=[handle('in', 'in', 'top', (EXEC_W / 2) / REPORT_W)])
    plan = plan_ids('plan')
    execution = {state: exec_ids(f'ex-{state}', state) for state in ('new', 'run', 'fail')}
    report = report_ids('report')
    connections = [
        *api_lines,
        line('request1', ('leave1', 'right'), ('src', 'in')),
        line('request2', ('leave2', 'right'), ('dst', 'in')),
        line('export', ('ex-fail-body', 'out'), ('report-body', 'in'), '書き出す', style=EXPORT_STYLE),
    ]
    request = ['connection/ex-run-trunk', 'connection/ex-run-api1', 'connection/ex-run-api2', 'connection/ex-run-through1', 'connection/ex-run-through2', 'connection/request1', 'connection/request2']
    put = {n: {'x': place['plan'][0] - plan_wait[0]} for n in plan}
    for index in (0, 1):
        dx = place[f'conn{index + 1}'][0] - conn_wait[index][0]
        put.update({f'conn{index + 1}': {'x': dx}, f'conn{index + 1}-words': {'x': dx}})
    moving = plan + ['conn1', 'conn1-words', 'conn2', 'conn2-words']
    return f'''# 移行検証の実行: 移行検証ツール（角の丸い枠、中に置き場所）に、検証計画と 2 つの DB接続が入る（何もない置き場所は破線）。
# 計画から検証実行が作られ（未実行）、実行すると、検証実行から API リクエストの線が DB接続を通って移行元と移行先へ出る（実行中）。
# 終わると状態が変わり（実行済み・一部が不合格）、実行から検証レポート（Excel）を書き出す。部品は migration-check-run-parts と
# 同じ定義から生成（script-figure/migration_check_figures.py）。白・黒・灰色だけ。
# 形式: cloud-dev-vis doc/card-diagram-usage-animation.md
version: 1
title: 移行検証の実行
diagram:
  defaults:
    connection:
      renderer: {{ type: smoothstep }}
      style: {{ stroke: "#737373", strokeWidth: 1.5 }}
      markerEnd: arrowClosed
  nodes:
{lines(nodes, '    ')}
  connections:
{lines(connections, '    ')}
stateList:
  - id: ready
    name: 準備
    description: 空のツールと、検証計画、2 つの DB接続
    hide: {flow(execution['new'] + execution['run'] + execution['fail'] + report + request + ['connection/export'])}
    view: all
    caption: 移行検証ツールの置き場所は空（破線）。検証計画と 2 つの DB接続が、それぞれの場所に入る
  - id: insert
    name: 計画と DB接続を入れる
    description: 計画と DB接続がツールに入る
    target: {flow(put)}
    caption: 計画と DB接続がツールに入る。実行の場所はまだ空
  - id: make
    name: 検証実行を作る
    description: 計画から検証実行が作られる（未実行）
    show: {flow(execution['new'])}
    caption: 計画から検証実行が作られる。実行は計画を凍結し、その手順に従う
  - id: run
    name: 実行する
    description: 検証実行から API リクエストが DB接続を通って出る
    hide: {flow(execution['new'])}
    show: {flow(execution['run'] + request)}
    caption: 実行中。検証実行から API リクエストが DB接続を通って移行元と移行先へ出る。どちらも変えない
  - id: result
    name: 結果が出る
    description: 実行が終わり、状態が変わる
    hide: {flow(execution['run'] + request)}
    show: {flow(execution['fail'])}
    caption: 実行済み。一部の行が不合格（差異・欠落）
  - id: report
    name: レポート
    description: 実行から検証レポート（Excel）を書き出す
    show: {flow(report + ['connection/export'])}
    caption: 実行から、検証レポート（Excel）を書き出す。差異と欠落の行（失敗した行）が載る
transitionList:
  - from: ready
    to: insert
    trackList:
      - {{ target: {flow(moving)}, at: 0, second: 1.1, ease: easeInOut }}
  - from: insert
    to: make
    trackList:
      - {{ target: {flow(execution['new'])}, at: 0, second: 0.5, ease: easeOut }}
  - from: make
    to: run
    trackList:
      - {{ target: {flow(execution['new'] + execution['run'])}, at: 0, second: 0.3 }}
      - {{ target: {flow(request)}, at: 0.2, second: 0.4 }}
      - {{ token: ex-run-trunk, at: 0.4, second: 0.25, color: "#171717" }}
      - {{ token: ex-run-api1, at: 0.65, second: 0.35, color: "#171717" }}
      - {{ token: ex-run-api2, at: 0.65, second: 0.35, color: "#525252" }}
      - {{ token: request1, at: 0.9, second: 0.6, color: "#171717", count: 3, gap: 0.3 }}
      - {{ token: request2, at: 0.9, second: 0.6, color: "#525252", count: 3, gap: 0.3 }}
  - from: run
    to: result
    trackList:
      - {{ target: {flow(request)}, at: 0, second: 0.3 }}
      - {{ target: {flow(execution['run'] + execution['fail'])}, at: 0.2, second: 0.4 }}
  - from: result
    to: report
    trackList:
      - {{ target: connection/export, at: 0, second: 0.4 }}
      - {{ token: export, at: 0.2, second: 0.6, color: "#171717" }}
      - {{ target: {flow(report)}, at: 0.6, second: 0.5, ease: spring }}
'''

# ------------------------------------------------------------------ the window cards (the action, the plan)

def wshape(nid, x, y, w, h, depth, fill, stroke, sides=None, handles=None):
    data = {'shape': 'rect', 'radius': 0, 'strokeWidth': 1}
    if sides: data['sideList'] = sides
    return {'id': nid, 'renderer': {'type': 'shape'}, 'position': {'x': x, 'y': y}, 'size': {'width': w, 'height': h}, 'depth': depth,
            'style': {'fill': fill, 'stroke': stroke}, 'data': data, 'handles': handles or []}

def wdot(nid, x, y, color):
    return {'id': nid, 'renderer': {'type': 'shape'}, 'position': {'x': x, 'y': y + 10}, 'size': {'width': 12, 'height': 12}, 'depth': 2,
            'style': {'fill': color, 'stroke': color}, 'data': {'shape': 'ellipse'}, 'handles': []}

def window(p, x, y, width, height, name, depth=0):
    # the frame and its bar: edges of 1px, so that a band from x 1, width - 2 wide, touches them
    # whatever the browser does with a part of a pixel (a 1.5px edge is drawn 1px wide by Chrome)
    return [
        wshape(f'{p}frame', x, y, width, height, depth, '#ffffff', '#a3a3a3'),
        wshape(f'{p}bar', x, y, width, 32, depth + 1, '#f5f5f5', '#a3a3a3'),
        wdot(f'{p}dot0', x + 12, y, '#d4d4d4'), wdot(f'{p}dot1', x + 30, y, '#a3a3a3'), wdot(f'{p}dot2', x + 48, y, '#737373'),
        text(f'{p}name', x + 72, y + 7, name, depth + 3, bold=True),
    ]

def section(p, prefix, x, y, width, head, rows, handles=None):
    nodes = [wshape(f'{p}{prefix}-band', x + 1, y, width - 2, 24, 2, '#f5f5f5', '#e5e5e5', sides=['top', 'bottom'], handles=handles)]
    for index, (dx, words) in enumerate(head):
        nodes.append(text(f'{p}{prefix}-title' if index == 0 else f'{p}{prefix}-head-{index}', x + dx, y + 4, words, 3, bold=True))
    for row_index, row in enumerate(rows):
        for col_index, (dx, words) in enumerate(row):
            suffix = 'k' if col_index == 0 else ('v' if len(row) == 2 else f'c{col_index}')
            nodes.append(text(f'{p}{prefix}-{row_index}-{suffix}', x + dx, y + 30 + 20 * row_index, words, 3))
    return nodes, y + 36 + 20 * len(rows)

# ------------------------------------------------------------------ figure: the table comparison action

CARD_W, CARD_H = 440, 320

def card(p, x, y):
    nodes = window(p, x, y, CARD_W, CARD_H, 'テーブル比較')
    yy = y + 32
    for prefix, head, rows in [
        ('g-table', [(14, 'テーブル')], [[(14, '移行元'), (104, '移行元テーブル')], [(14, '移行先'), (104, '移行先テーブル')]]),
        ('g-row', [(14, '行')], [[(14, '行数'), (104, '両側の行数を比べる')], [(14, '比べる行'), (104, '全件')], [(14, '特定方法'), (104, 'キー：列 A → 列 A′')]]),
        # a column of the source held against a column of the target, and how
        ('g-col', [(14, '移行元の列'), (170, '移行先の列'), (296, '比べ方')], [
            [(14, '列 A'), (170, '列 A′'), (296, '同じ値')], [(14, '列 B'), (170, '列 B′'), (296, '日付として')],
            [(14, '列 C（ルックアップ）'), (170, '列 C′'), (296, '同じレコード')], [(14, '列 D（選択肢セット）'), (170, '列 D′'), (296, '対応表で変換')]]),
    ]:
        part, yy = section(p, prefix, x, yy, CARD_W, head, rows)
        nodes += part
    assert yy == y + CARD_H
    return nodes

# where the words a part of the card is said by stand (from the top left of the card): a curve explaining
# that part leaves just after them; several lines (the two tables, the way of every column) a bracket
# closing them, the curve leaving its middle. The rows of the sections: section() above
CARD_TEXT_H = 18
def card_explain_from(card_x, card_y):
    table_end = max(words_end(104, '移行元テーブル'), words_end(104, '移行先テーブル')) + WORDS_GAP
    way_list = ['比べ方', '同じ値', '日付として', '同じレコード', '対応表で変換']
    way_end = max(words_end(296, words) for words in way_list) + WORDS_GAP
    brackets = [
        bracket('x-table-bracket', card_x + table_end, card_y + 62 + 2, card_y + 82 + CARD_TEXT_H - 2),
        bracket('x-column-bracket', card_x + way_end, card_y + 208 + 2, card_y + 294 + CARD_TEXT_H - 2),
    ]
    start = {
        'table': (card_x + table_end + 12, card_y + (62 + 82 + CARD_TEXT_H) / 2),
        'compare-row': (card_x + words_end(104, '全件') + WORDS_GAP, card_y + 158 + 9),
        'identify': (card_x + words_end(104, 'キー：列 A → 列 A′') + WORDS_GAP, card_y + 178 + 9),
        'column': (card_x + way_end + 12, card_y + (208 + 294 + CARD_TEXT_H) / 2),
    }
    return start, brackets

def card_back(p, x, y, depth):
    # a card behind another: only its edges show, so its frame, its bar and its bands
    nodes = [
        wshape(f'{p}frame', x, y, CARD_W, CARD_H, depth, '#ffffff', '#a3a3a3'),
        wshape(f'{p}bar', x, y, CARD_W, 32, depth, '#f5f5f5', '#a3a3a3'),
    ]
    for index, band_y in enumerate([32, 108, 204]):
        nodes.append(wshape(f'{p}band{index}', x + 1, y + band_y, CARD_W - 2, 24, depth, '#f5f5f5', '#e5e5e5', sides=['top', 'bottom']))
    return nodes

STACK_COUNT, STACK_STEP = 4, 8
STACK_W, STACK_H = CARD_W + STACK_STEP * (STACK_COUNT - 1), CARD_H + STACK_STEP * (STACK_COUNT - 1)

def stack(p, x, y):
    # the front card at (x, y + the rise of the stack); each further back a step right and a step up
    nodes = []
    rise = STACK_STEP * (STACK_COUNT - 1)
    for index in range(STACK_COUNT - 1, 0, -1):
        back = card_back(f'{p}back{index}-', x + STACK_STEP * index, y + rise - STACK_STEP * index, 0)
        nodes += [{**n, 'depth': (STACK_COUNT - index) * 4 - 4 + min(n['depth'], 1)} for n in back]
    front = card(p, x, y + rise)
    nodes += [{**n, 'depth': (STACK_COUNT - 1) * 4 + n['depth']} for n in front]
    return nodes

# ------------------------------------------------------------------ the graphs (Mermaid)

# Mermaid reads its settings here (an %%{init}%% line is ignored). The font holds Japanese, so a label is
# measured and drawn in one font (the default has none: a browser draws the Japanese in a wider one and the
# words overflow their box); a label wraps only where a <br/> says, so every word of it is shown.
MERMAID_HEAD = """---
config:
  # labels as text of the svg, measured by the svg (getBBox): an html label is measured on the screen, so in
  # a canvas zoomed out (a card holding the graph) it measured small and its words were cut off
  htmlLabels: false
  theme: neutral
  themeVariables:
    fontFamily: "'Hiragino Sans', 'Yu Gothic UI', 'Meiryo', 'Noto Sans JP', 'Noto Sans CJK JP', sans-serif"
    fontSize: 14px
  flowchart:
    curve: basis
    nodeSpacing: 40
    rankSpacing: 48
    padding: 16
    wrappingWidth: 400
    htmlLabels: false
---
"""

def creation_text():
    # how an action is made, as db-migration-tool asks it (@react-doc-apps/db-migration/doc/chk_impl_ui.md:
    # actions added from pairs of tables, a questionnaire): the two tables, then what is compared, each
    # kind its own steps; the tables copied into the plan; then saved
    return MERMAID_HEAD + """%% アクションができるまで（移行検証計画）。生成: script-figure/migration_check_figures.py
%% 出典: db-migration-tool doc/chk_impl_ui.md（アクションの追加）、doc/chk_impl_action.md（2 つの種類、規則の提案）
flowchart TD
  start(["移行検証計画のページ<br/>アクションを追加…"])
  maps(["テーブルマップから追加<br/>移行計画のテーブルの組から、まとめて"])
  q1["1. 読むテーブル<br/>移行元の対象テーブルから選ぶ"]
  q2["2. 照らすテーブル<br/>移行先から選ぶ（近いものが先頭）"]
  q3{"3. 何を比べる？"}
  start --> q1 --> q2 --> q3

  subgraph count["行数比較"]
    direction TB
    c1["数える行<br/>両側それぞれに条件（任意）"]
    c2["結果<br/>両側の数が同じなら 一致"]
    c1 --> c2
  end

  subgraph compare["テーブル比較（行の比較）"]
    direction TB
    k1["列を突き合わせ、比べ方を提案<br/>論理名・表示名・型から"]
    k2["特定方法<br/>同じ ID（既定）"]
    k3["比べる行<br/>全件（既定）"]
    k1 --> k2 --> k3
  end

  q3 -- "行の数" --> c1
  q3 -- "行と列の中身" --> k1
  maps --> k1

  add["計画の末尾に追加（下書き）<br/>2 つのテーブルを計画にコピー（一度だけ）"]
  c2 --> add
  k3 --> add

  fix["人が図の上で直す<br/>特定方法をキー列に<br/>比べる行に条件・指定した行<br/>列ごとの比べ方"]
  save(["保存<br/>今の版に、または新しい版として"])
  add --> fix --> save
"""

def judgment_text():
    # how a row of a table comparison is judged, column by column, each way of comparing its own branch, and
    # what is kept of the row (@react-doc-apps/db-migration/doc/chk_impl_action.md: how a row finds its row,
    # column rules, what becomes of a row, a row not judged)
    return MERMAID_HEAD + """%% テーブル比較：1 行の判定と記録。生成: script-figure/migration_check_figures.py
%% 出典: db-migration-tool doc/chk_impl_action.md（特定方法、列の規則、行の結果、判定できない行）
flowchart TD
  row(["移行元の 1 行"])
  find{"特定方法で<br/>移行先の行を探す"}
  row --> find
  find -- "ない" --> missing["欠落<br/>記録：行の ID、探したキー"]
  find -- "複数" --> amb["複数該当<br/>記録：当たった行の ID と、その数"]
  find -- "キーが空・作れない" --> failed["判定不可<br/>記録：理由と原因<br/>（列、どちら側、値、ステップ）"]
  find -- "1 つ" --> type{"列ごとに<br/>比べ方は？"}

  type -- "同じ値（既定）" --> v["列の型どおりに比べる<br/>空と空の文字は同じ<br/>時刻は時点、ID は大小を見ない"]
  type -- "ステップ" --> st["移行元の値をステップに通して比べる<br/>（全角→半角 など。移行先も通せる）"]
  type -- "ルックアップ" --> lk{"どう同じとする？"}
  lk -- "ID" --> lid["同じ ID か<br/>（名前も見るなら名前も）"]
  lk -- "名前" --> lname["参照先の名前が同じか"]
  lk -- "参照先のレコード" --> lrec["参照先のレコードの<br/>組にした列が同じか"]
  type -- "選択肢" --> ch["同じ選択肢か<br/>値・ラベル・対応表で変換して"]
  type -- "廃棄" --> ig["比べない<br/>（理由を残す）"]

  same{"同じか？"}
  v --> same
  st --> same
  lid --> same
  lname --> same
  lrec --> same
  ch --> same

  same -- "比べた列がすべて同じ" --> ok["一致<br/>記録：行の ID、移行先の行の ID"]
  same -- "違う列がある" --> diff["不一致<br/>記録：違う列ごとに<br/>移行元の値／移行先の値<br/>（ステップ後の値も。ルックアップは<br/>名前・参照先のレコードの違い）"]
  same -- "比べられない<br/>（ステップが値を受け付けない、<br/>参照先のレコードがない）" --> failed
"""

def mermaid_card(nid, x, y, width, item_id, title):
    # a graph held by a card (card-comp: the component DiagramMermaid, its item named), as wide as given
    return {'id': nid, 'renderer': {'type': 'card-comp'}, 'position': {'x': x, 'y': y}, 'size': {'width': width, 'height': 'auto'},
            'data': {'comp': 'DiagramMermaid', 'props': {'title': title}, 'lang': 'asset', 'raw': f'store: local\nitemId: {item_id}\n'}, 'handles': []}

# ------------------------------------------------------------------ the three ways a lookup is compared

# (@react-doc-apps/db-migration/doc/chk_impl_action.md#column-rules, lookup: by id, by name, by record)
# Each way a band: four tables, the source's at the left, the target's at the right; above, the table
# whose column is a lookup (社員, its 部署), under it the table it refers to (部署), one row of each in focus;
# a line from the lookup to the record it refers to, and one between the two sides at what is compared.
MINI_W, MINI_COL = 270, (10, 80, 172)
MINI_ROW = 22

def mini_table(p, x, y, name, header, row_list, focus, bold_col=None):
    # a small table: its name, its columns, its rows, the row in focus shaded (the cell compared bold)
    height = 50 + MINI_ROW * len(row_list) + 6
    nodes = [
        rect(f'{p}frame', x, y, MINI_W, height, 2, '#ffffff', '#a3a3a3', width=1),
        rect(f'{p}head', x + 1, y + 1, MINI_W - 2, 24, 3, '#f5f5f5', '#e5e5e5', width=1, sides=['bottom']),
        text(f'{p}name', x + 8, y + 3, name, 4, bold=True),
        rect(f'{p}focus', x + 1, y + 50 + MINI_ROW * focus - 2, MINI_W - 2, MINI_ROW, 3, '#ececec'),
    ]
    for col, words in enumerate(header):
        nodes.append(text(f'{p}h{col}', x + MINI_COL[col], y + 27, words, 4, bold=True))
    for row, values in enumerate(row_list):
        for col, words in enumerate(values):
            nodes.append(text(f'{p}r{row}c{col}', x + MINI_COL[col], y + 50 + MINI_ROW * row, words, 4, bold=(row == focus and col == bold_col)))
    focus_y = y + 50 + MINI_ROW * focus + 9
    return nodes, height, focus_y

LOOKUP_WAY_LIST = [
    ('id', 'ID が同じ', '参照している ID が同じなら一致（ID が移行で変わらないとき）',
     [('e-1', '佐藤', 'd-01'), ('e-2', '鈴木', 'd-02')], [('d-01', '営業部', 'S10'), ('d-02', '総務部', 'S20')],
     [('e-1', '佐藤', 'd-01'), ('e-2', '鈴木', 'd-02')], [('d-01', '営業部', 'S10'), ('d-02', '総務部', 'S20')],
     'upper', 2, '同じ ID（d-01）'),
    ('name', '名前が同じ', 'ID は違っても、参照先のレコードの名前が同じなら一致',
     [('e-1', '佐藤', 'd-01'), ('e-2', '鈴木', 'd-02')], [('d-01', '営業部', 'S10'), ('d-02', '総務部', 'S20')],
     [('n-31', '佐藤', 'x-77'), ('n-32', '鈴木', 'x-78')], [('x-77', '営業部', 'T-1'), ('x-78', '総務部', 'T-2')],
     'lower', 1, '同じ名前（営業部）'),
    ('record', '参照先の別のキーが同じ', '参照先のレコードの、組にした列（ここでは コード）が同じなら一致',
     [('e-1', '佐藤', 'd-01'), ('e-2', '鈴木', 'd-02')], [('d-01', '営業部', 'S10'), ('d-02', '総務部', 'S20')],
     [('n-31', '佐藤', 'x-77'), ('n-32', '鈴木', 'x-78')], [('x-77', '営業本部', 'S10'), ('x-78', '総務本部', 'S20')],
     'lower', 2, '同じコード（S10）'),
]

def lookup_scene():
    nodes, lines_ = [], []
    gap_x, src_x = 260, 0
    tgt_x = src_x + MINI_W + gap_x
    nodes += [
        text('side-source', src_x, -36, '移行元', 2, bold=True, size='m'),
        text('side-target', tgt_x, -36, '移行先', 2, bold=True, size='m'),
    ]
    y = 0
    refer = {'stroke': '#a3a3a3', 'strokeWidth': 1.5}
    for index, (key, title, words, src_up, src_down, tgt_up, tgt_down, level, col, compare) in enumerate(LOOKUP_WAY_LIST):
        nodes += [
            text(f'{key}-title', src_x, y, f'{index + 1}. {title}', 2, bold=True, size='m'),
            text(f'{key}-words', src_x, y + 24, words, 2),
        ]
        top = y + 60
        tables = {}
        for side, x, up, down in (('s', src_x, src_up, src_down), ('t', tgt_x, tgt_up, tgt_down)):
            up_bold = col if level == 'upper' else None
            down_bold = col if level == 'lower' else None
            up_nodes, up_h, up_focus = mini_table(f'{key}-{side}u-', x, top, '社員' if side == 's' else '社員′', ('ID', '名前', '部署'), up, 0, up_bold)
            down_y = top + up_h + 44
            down_nodes, down_h, down_focus = mini_table(f'{key}-{side}d-', x, down_y, '部署' if side == 's' else '部署′', ('ID', '名前', 'コード'), down, 0, down_bold)
            nodes += up_nodes + down_nodes
            tables[side] = (x, up_focus, down_focus, down_y + down_h)
            # the lookup: from the value of 部署 in focus to the record it refers to
            lookup_x = x + MINI_COL[2] + 6 + words_w(up[0][2]) * 1.1 + WORDS_GAP
            nodes += [point(f'{key}-{side}-ref-from', lookup_x, up_focus, 'right', 'out'), point(f'{key}-{side}-ref-to', x + MINI_W, down_focus, 'right')]
            lines_.append(line(f'{key}-{side}-ref', (f'{key}-{side}-ref-from', 'right'), (f'{key}-{side}-ref-to', 'right'), '参照', style=refer, depth=LINE_OVER))
        # what is compared: the two sides, at the row and the cell compared
        compare_y = tables['s'][1] if level == 'upper' else tables['s'][2]
        nodes += [point(f'{key}-cmp-from', src_x + MINI_W, compare_y, 'right', 'out'), point(f'{key}-cmp-to', tgt_x, compare_y, 'left')]
        lines_.append(line(f'{key}-cmp', (f'{key}-cmp-from', 'right'), (f'{key}-cmp-to', 'left'), f'{compare} → 一致', renderer={'type': 'straight'}, markerStart='arrowClosed'))
        y = max(tables['s'][3], tables['t'][3]) + 70
    boxes = [region('lookup-whole', -40, -80, tgt_x + MINI_W + 80, y + 40, 'すべて')]
    return boxes + nodes, lines_

# what a part of the action card means, and what can be set under it, each in a box the part points at with
# a curve (as db-migration-tool does it: @react-doc-apps/db-migration/doc/chk_impl_action.md)
EXPLAIN_W, EXPLAIN_LINE = 400, 19
EXPLAIN_LIST = [
    ('table', 'テーブル：比べる 2 つのテーブル', [
        '移行元のテーブルと移行先のテーブル',
        '計画のテーブル（コピー）を名前で指す',
    ]),
    ('compare-row', '比べる行：どの行を確かめるか', [
        '全件：移行元のすべての行（既定）',
        '指定した行：行の ID を並べる（派生した実行もこれ）',
        'それぞれに条件を足せる：両側に「列 演算子 値」',
        '　and / or / not でつなぎ、入れ子にできる',
    ]),
    ('identify', '特定方法：移行先の行の見つけ方', [
        '同じ ID（既定）：移行元と同じ ID の行。なければ 欠落',
        'キー：キー列の値が同じ行',
        '　設定：キー列の組（移行元の列 → 移行先の列）',
        '　　　　移行元の値に通すステップ（任意）',
        '　なければ 欠落、複数あれば あいまい、キーが空なら 判定不可',
        '移行計画のテーブルマップから：移行と同じ見つけ方',
    ]),
    ('column', '列 → 列：移行元の列と移行先の列を組にして比べる', [
        '同じ値（既定）：列の型どおりに比べる',
        'ステップ：移行元の値を変えてから比べる（全角→半角 など）',
        'ルックアップ：ID が同じ／名前が同じ／参照先の別のキーが同じ',
        '選択肢：同じ選択肢（値、ラベル、対応表で変換）',
        '廃棄：比べない（理由を残す）',
    ]),
]

EXPLAIN_TOP = {}        # (prefix, key): the top left of the box drawn last for it

def explain_column(prefix, item_list, box_x, top, width=None, via_x=None):
    # boxes one under another from top, each pointed at by a curve from where its thing stands:
    # item_list [(key, title, lines, (from_x, from_y))]; via_x: the edge of what the thing stands in (a card),
    # the line straight and level to it, the curve after it; answers the nodes, the lines and the bottom
    width = width or EXPLAIN_W
    nodes, lines_, y = [], [], top
    for key, title, line_list, (from_x, from_y) in item_list:
        height = 34 + EXPLAIN_LINE * len(line_list) + 8
        EXPLAIN_TOP[(prefix, key)] = (box_x, y)
        nodes.append(rect(f'{prefix}{key}', box_x, y, width, height, 2, '#ffffff', '#a3a3a3', width=1, radius=6, handles=[handle('in', 'in', 'left', 22 / height)]))
        nodes.append(text(f'{prefix}{key}-title', box_x + 10, y + 8, title, 3, bold=True))
        for index, words in enumerate(line_list):
            nodes.append(text(f'{prefix}{key}-{index}', box_x + 10, y + 32 + EXPLAIN_LINE * index, words, 3))
        nodes.append(point(f'{prefix}{key}-from', from_x, from_y, 'right', 'out'))
        curve_from = f'{prefix}{key}-from'
        if via_x is not None:
            nodes += [point(f'{prefix}{key}-edge-in', via_x, from_y, 'left'), point(f'{prefix}{key}-edge', via_x, from_y, 'right', 'out')]
            lines_.append(line(f'{prefix}{key}-level', (curve_from, 'right'), (f'{prefix}{key}-edge-in', 'left'), renderer={'type': 'straight'}, depth=LINE_OVER, **PLAIN))
            curve_from = f'{prefix}{key}-edge'
        lines_.append(line(f'{prefix}{key}-line', (curve_from, 'right'), (f'{prefix}{key}', 'in'), renderer={'type': 'bezier'}, depth=LINE_OVER))
        y += height + 16
    return nodes, lines_, y - 16

def explain_boxes(card_x, card_y, box_x, top):
    # what each part of the action card means, pointed at from the words it is said by
    start, brackets = card_explain_from(card_x, card_y)
    nodes, lines_, bottom = explain_column('x-', [(key, title, line_list, start[key]) for key, title, line_list in EXPLAIN_LIST], box_x, top, via_x=card_x + CARD_W)
    return brackets + nodes, lines_, bottom

LOOKUP_LINK_W = 300     # room at the right of the explanations for the label of the lookups

def action_text():
    notes_x = CARD_W + 120
    nodes = card('', 0, 0)
    explain_nodes, explain_lines, explain_bottom = explain_boxes(0, 0, notes_x, -150)
    nodes += explain_nodes
    # the three ways a lookup is compared, each shown in a scene of its own: a curve from their line
    box_x, box_y = EXPLAIN_TOP[('x-', 'column')]
    lookup_words = next(words for words in dict((k, l) for k, _, l in EXPLAIN_LIST)['column'] if words.startswith('ルックアップ'))
    lookup_index = dict((k, l) for k, _, l in EXPLAIN_LIST)['column'].index(lookup_words)
    lookup_y = box_y + 32 + EXPLAIN_LINE * lookup_index + 9
    nodes += [
        point('lookup-from', words_end(box_x + 10, lookup_words) + WORDS_GAP, lookup_y, 'right', 'out'),
        point('lookup-edge-in', box_x + EXPLAIN_W, lookup_y, 'left'), point('lookup-edge', box_x + EXPLAIN_W, lookup_y, 'right', 'out'),
        {'id': 'lookup-link', 'renderer': {'type': 'scene-link'}, 'position': {'x': box_x + EXPLAIN_W + 70, 'y': lookup_y + LOOKUP_LINK_DY}, 'link': '/card/lookup',
         'data': {'title': '※ ルックアップの比べ方', 'icon': 'file', 'tone': 'slate'}, 'handles': [handle('in', 'in', 'left')]},
    ]
    explain_lines += [
        line('lookup-level', ('lookup-from', 'right'), ('lookup-edge-in', 'left'), renderer={'type': 'straight'}, depth=LINE_OVER, **PLAIN),
        line('lookup-line', ('lookup-edge', 'right'), ('lookup-link', 'in'), renderer={'type': 'bezier'}, depth=LINE_OVER),
    ]
    # how a row is judged, column by column (a graph): a curve from the title of the box of the columns
    column_title = next(t for k, t, _ in EXPLAIN_LIST if k == 'column')
    title_y = box_y + 8 + 9
    nodes += [
        point('judge-from', words_end(box_x + 10, column_title, bold=True) + WORDS_GAP, title_y, 'right', 'out'),
        point('judge-edge-in', box_x + EXPLAIN_W, title_y, 'left'), point('judge-edge', box_x + EXPLAIN_W, title_y, 'right', 'out'),
        {'id': 'judge-link', 'renderer': {'type': 'scene-link'}, 'position': {'x': box_x + EXPLAIN_W + 70, 'y': title_y - 64}, 'link': '/card/judge',
         'data': {'title': '※ 列ごとの判定と記録', 'icon': 'workflow', 'tone': 'slate'}, 'handles': [handle('in', 'in', 'left')]},
    ]
    explain_lines += [
        line('judge-level', ('judge-from', 'right'), ('judge-edge-in', 'left'), renderer={'type': 'straight'}, depth=LINE_OVER, **PLAIN),
        line('judge-line', ('judge-edge', 'right'), ('judge-link', 'in'), renderer={'type': 'bezier'}, depth=LINE_OVER),
    ]
    lookup_nodes, lookup_lines = lookup_scene()
    # no region: the camera fits the graph as drawn (its height is known once it is drawn)
    judge_nodes = [mermaid_card('judge-graph', 0, 0, 1100, ITEM_JUDGMENT, 'テーブル比較：1 行の判定と記録')]
    stack_x = notes_x + EXPLAIN_W + LOOKUP_LINK_W + 60
    stack_y = -(STACK_H - CARD_H)
    nodes += stack('s-', stack_x, stack_y)
    nodes.append(caption('card-caption', 0, CARD_H + 16, CARD_W, 'アクションカード'))
    nodes.append(caption('stack-caption', stack_x, CARD_H + 16, STACK_W, '重ねたカード（計画のアクション）'))
    boxes = [
        region('whole', -40, -190, stack_x + STACK_W + 80, explain_bottom + 230, 'すべて'),
        region('card', 0, 0, CARD_W, CARD_H, 'アクションカード'),
        region('explained', *action_explained_box(), 'カードと各部の意味'),
        region('stack', stack_x, stack_y, STACK_W, STACK_H, '重ねたカード'),
    ]
    return f'''# テーブル比較アクション: 移行検証計画の 1 つのアクション（カード）。文書のように読むカード: 窓の帯（3 つの点、名前）と、
# まとまりごとの帯（テーブル、行、列: 区切りを兼ねる）、その下に詰めた「キー 値」の行。列のまとまりは 移行元の列 ｜ 移行先の列 ｜ 比べ方。
# 選んだ値はそのまま書く（選択の見た目にしない）。各部から曲線で説明の箱へ: その意味と、選べるものと、その下で決めること。
# 1 つのキャンバスに: カード、その右に各部の意味、さらに右に重ねたカード（計画のアクション: {STACK_COUNT} 枚、奥のものほど
# {STACK_STEP} 右・{STACK_STEP} 上。奥のカードは見える縁だけ: 枠、帯）。
# 部品として使う: ほかの図は mountList でこの項目を取り込み、/card を scene-embed で埋め込み、box で領域を選ぶ
# （card: カードだけ、explained: カードと説明、stack: 重ねたカード。isFrameHidden: 枠なし）。
# 見た目: 白・黒・灰色だけ、明るい地、ページの書体、詰めた行（20）、例のテーブル名・列名は使わない（列 A、列 B …）。
# 枠の線は 1px: 帯は x 1 から幅 338 で、枠の内側にちょうど接する。生成: script-figure/migration_check_figures.py
version: 1
title: テーブル比較アクション
sceneList:
  - path: /card
    label: テーブル比較アクション
    title: テーブル比較アクション
    diagram:
{CONNECTION_DEFAULT}
      nodes:
{lines(boxes + nodes)}
      connections:
{lines(explain_lines)}
  # how a row is judged, column by column (opened by the label beside the title of the box of the columns)
  - path: /card/judge
    label: 列ごとの判定と記録
    title: 列ごとの判定と記録
    diagram:
      nodes:
{lines(judge_nodes)}
  # the three ways a lookup is compared (opened by the label beside the explanation of the columns)
  - path: /card/lookup
    label: ルックアップの比べ方
    title: ルックアップの比べ方
    diagram:
{CONNECTION_DEFAULT}
      nodes:
{lines(lookup_nodes)}
      connections:
{lines(lookup_lines)}
'''

# ------------------------------------------------------------------ figure: the plan document

PLAN_DOC_W = 760

def plan_document(x, y, with_handle):
    nodes = window('', x, y, PLAN_DOC_W, 0, '移行検証計画')
    yy = y + 32
    action_y = None
    for prefix, head, rows in [
        ('p-plan', [(14, '基本情報')], [
            [(14, '名前'), (150, '移行元と移行先の比較')],
            [(14, 'バージョン'), (150, '2/2（読んでいる）')],
            [(14, '固定'), (150, 'バージョン 1（実行が作成された）')],
            [(14, '未保存の変更'), (150, 'なし')],
            [(14, '実行'), (150, '実行できる（警告 1）')],
        ]),
        ('p-param', [(14, 'パラメーター'), (130, '種類'), (260, '結び付け先'), (470, '対象')], [
            [(14, '移行元'), (130, 'データベース'), (260, '移行元データベース（接続 ×2）'), (470, 'テーブル 11/1 200')],
            [(14, '移行先'), (130, 'データベース'), (260, '移行先データベース（プール）'), (470, 'テーブル 9/980')],
            [(14, '移行'), (130, '移行計画'), (260, '移行計画（任意）'), (470, 'ルールを取り込む')],
        ]),
        ('p-table', [(14, '計画のテーブル'), (200, '所在を想定するデータベース'), (400, 'バージョン'), (500, 'コピー元')], [
            [(14, '移行元テーブル A'), (200, '移行元'), (400, '1'), (500, '移行元の読み取り')],
            [(14, '移行先テーブル A'), (200, '移行先'), (400, '2'), (500, '移行元テーブル A のコピー')],
            [(14, '移行元テーブル B'), (200, '移行元'), (400, '1'), (500, '移行元の読み取り')],
            [(14, '移行先テーブル B'), (200, '移行先'), (400, '1'), (500, '移行計画のテーブル')],
        ]),
        ('p-choice', [(14, '選択肢セット'), (200, 'パラメーター'), (500, 'コピー元')], [
            [(14, '選択肢セット X'), (200, '移行元'), (500, 'テーブルと一緒に')],
            [(14, '選択肢セット X′'), (200, '移行先'), (500, 'テーブルと一緒に')],
        ]),
        ('p-action', [(14, 'アクション（順に実行）'), (200, '読むテーブル'), (520, '状態')], [
            [(14, '1　テーブル比較'), (200, '移行元テーブル A → 移行先テーブル A'), (520, '実行できる')],
            [(14, '2　行数比較'), (200, '移行元テーブル A → 移行先テーブル A'), (520, '実行できる')],
            [(14, '3　テーブル比較'), (200, '移行元テーブル B → 移行先テーブル B'), (520, '警告：列 C がない（比べない）')],
        ]),
        ('p-map', [(14, '選択肢セットの対応'), (200, '移行元'), (400, '移行先'), (580, '対応のない値')], [
            [(14, '対応表 1'), (200, '選択肢セット X'), (400, '選択肢セット X′'), (580, '差異にする')],
        ]),
        ('p-option', [(14, 'オプション')], [
            [(14, 'バッチの行数'), (200, '1 000'), (400, '同時に実行するバッチ数'), (600, '4')],
            [(14, '一度に読む行数'), (200, '500'), (400, '結果の見本'), (600, '100 行')],
            [(14, '再試行'), (200, '3 回'), (400, '応答を待つ時間'), (600, '120 秒')],
        ]),
    ]:
        handles = [handle('out', 'out', 'right')] if prefix == 'p-action' and with_handle else None
        if prefix == 'p-action': action_y = yy
        part, yy = section('', prefix, x, yy, PLAN_DOC_W, head, rows, handles)
        nodes += part
    height = yy - y
    nodes[0] = wshape('frame', x, y, PLAN_DOC_W, height, 0, '#ffffff', '#a3a3a3')
    return nodes, height, action_y

def plan_text():
    abstract_x = 0
    doc_x = PLAN_W + 100
    doc, doc_h, action_y = plan_document(doc_x, 0, True)
    stack_x = doc_x + PLAN_DOC_W + 120
    stack_y = action_y + 12 - STACK_H // 2
    nodes = [
        {'id': 'abstract', 'renderer': {'type': 'scene-embed'}, 'position': {'x': abstract_x, 'y': 0}, 'size': {'width': PLAN_W, 'height': PLAN_H}, 'depth': 1,
         'data': {'scene': '/parts/parts', 'box': 'plan', 'isFrameHidden': True, 'isChromeHidden': True, 'title': '移行検証計画（抽象）'}, 'handles': []},
        caption('abstract-caption', abstract_x - 50, PLAN_H + 12, PLAN_W + 100, '抽象：部品、アニメーション'),
    ]
    nodes += doc
    nodes.append(caption('document-caption', doc_x, doc_h + 16, PLAN_DOC_W, '文書'))
    nodes += [
        {'id': 'actions', 'renderer': {'type': 'scene-embed'}, 'position': {'x': stack_x, 'y': stack_y}, 'size': {'width': STACK_W, 'height': STACK_H}, 'depth': 1,
         'data': {'scene': '/action/card', 'box': 'stack', 'isFrameHidden': True, 'isChromeHidden': True, 'title': 'アクションのカード'}, 'handles': [handle('in', 'in', 'left')]},
        caption('actions-caption', stack_x, stack_y + STACK_H + 16, STACK_W, 'アクション：1 枚ずつのカード、手前から順に実行'),
    ]
    boxes = [
        region('whole', -40, -40, stack_x + STACK_W + 80, doc_h + 96, 'すべて'),
        region('document', doc_x, 0, PLAN_DOC_W, doc_h, '文書'),
    ]
    return f'''# 移行検証計画: 計画の形をいくつか並べる。左に抽象（小さなカード: migration-check-run-parts の部品 plan を埋め込む）、
# 中央に文書（テーブル比較アクションのカードと同じ見た目で、まとまりが多い: 基本情報、パラメーター、計画のテーブル、
# 選択肢セット、アクション（順に実行）、選択肢セットの対応、オプション。出典: db-migration-tool doc/chk_impl.md#the-check-plan）、
# 右にアクションのカード（テーブル比較アクションの領域 stack を埋め込み、アクションの帯から線で結ぶ）。1 つのキャンバス。
# 部品として使う: 領域 document が文書だけ。白・黒・灰色だけ。枠の線は 1px、帯は x 1 から幅 {PLAN_DOC_W - 2}。生成: script-figure/migration_check_figures.py
version: 1
title: 移行検証計画
mountList:
  - path: /action
    label: テーブル比較アクション
    from: {{ asset: {{ store: local, itemId: {ITEM_ACTION} }} }}
  - path: /parts
    label: 移行検証の部品
    from: {{ asset: {{ store: local, itemId: {ITEM_PARTS} }} }}
sceneList:
  - path: /plan
    label: 移行検証計画
    title: 移行検証計画
    diagram:
      defaults:
        connection:
          renderer: {{ type: smoothstep }}
          style: {{ stroke: "#737373", strokeWidth: 1.5 }}
          markerEnd: arrowClosed
      nodes:
{lines(boxes + nodes)}
      connections:
        - {{ id: to-actions, source: {{ nodeId: p-action-band, handleId: out }}, target: {{ nodeId: actions, handleId: in }} }}
'''

# ------------------------------------------------------------------ the details of the plan (a scene of the flow)

def action_explained_box():
    # the region explained of the action figure: the card, the explanations of its parts, the label of the lookups
    _, _, bottom = explain_boxes(0, 0, CARD_W + 120, -150)
    return (0, -150, CARD_W + 120 + EXPLAIN_W + LOOKUP_LINK_W, max(bottom, lookup_line_y() + LOOKUP_LINK_DY + 44) + 150)

def lookup_line_y():
    # the middle of the line of the lookups in the box of the columns (the boxes placed already)
    _, box_y = EXPLAIN_TOP[('x-', 'column')]
    line_list = dict((k, l) for k, _, l in EXPLAIN_LIST)['column']
    index = next(i for i, words in enumerate(line_list) if words.startswith('ルックアップ'))
    return box_y + 32 + EXPLAIN_LINE * index + 9

LOOKUP_LINK_DY = 30     # the label of the lookups this far under their line

# The plan as it is inside (/flow/plan, opened by the label under the plan in the flow): a sheet of paper
# holding its actions, cards stacked (each further back a step right and a step up), drawn without what they
# say; a curve leaves the front card for the table comparison action read in full (the region card of the
# action figure, embedded). Cards of an action, abstract: a window's frame, its bar (three dots, its name),
# light lines for what it says.
ABSTRACT_W, ABSTRACT_H = 260, 150

def action_abstract(p, x, y, depth, is_front, handles=None):
    nodes = [
        wshape(f'{p}frame', x, y, ABSTRACT_W, ABSTRACT_H, depth, '#ffffff', '#a3a3a3', handles=handles),
        wshape(f'{p}bar', x, y, ABSTRACT_W, 28, depth + 1, '#f5f5f5', '#a3a3a3'),
    ]
    if is_front:
        nodes += [{**wdot(f'{p}dot{i}', x + 10 + 16 * i, y - 2, color), 'size': {'width': 12, 'height': 12}, 'depth': depth + 2}
                  for i, color in enumerate(('#d4d4d4', '#a3a3a3', '#737373'))]
        nodes.append(text(f'{p}name', x + 62, y + 4, 'テーブル比較', depth + 2, bold=True))
        for index, width in enumerate((180, 130, 160, 110)):
            nodes.append(rect(f'{p}line{index + 1}', x + 16, y + 44 + 24 * index, width, 12, depth + 2, '#e5e5e5', radius=3))
    return nodes

PLAN_INFO = [('名前', '移行元と移行先の比較'), ('バージョン', '2'), ('パラメーター', '移行元、移行先（DB接続）'), ('アクション', '4（テーブル比較 3、行数比較 1）')]

ROW_COUNT_W = 360

def row_count_card(p, x, y):
    # the other kind of action: the two tables counted, each its rows its conditions keep
    nodes = window(p, x, y, ROW_COUNT_W, 0, '行数比較')
    yy = y + 32
    for prefix, head, rows in [
        ('c-table', [(14, 'テーブル')], [[(14, '移行元'), (104, '移行元テーブル')], [(14, '移行先'), (104, '移行先テーブル')]]),
        ('c-row', [(14, '数える行')], [[(14, '移行元'), (104, '全件（条件を足せる）')], [(14, '移行先'), (104, '全件（条件を足せる）')]]),
        ('c-result', [(14, '結果')], [[(14, '一致'), (104, '両側の行の数が同じ')], [(14, '不一致'), (104, '数が違う（両側の数を記録）')]]),
    ]:
        part, yy = section(p, prefix, x, yy, ROW_COUNT_W, head, rows)
        nodes += part
    nodes[0] = wshape(f'{p}frame', x, y, ROW_COUNT_W, yy - y, 0, '#ffffff', '#a3a3a3')
    return nodes, yy - y

def plan_detail_scene():
    count, step = 4, 10
    sheet_x, sheet_y, sheet_w = 0, 0, 24 + ABSTRACT_W + step * (count - 1) + 80
    stack_top = 70 + 19 * len(PLAN_INFO) + 42 + step * (count - 1)
    sheet_h = stack_top + ABSTRACT_H + 24
    nodes = [
        rect('sheet', sheet_x, sheet_y, sheet_w, sheet_h, 0, '#ffffff', INK),
        text('sheet-title', sheet_x + 14, sheet_y + 12, '検証計画', 2, bold=True, size='l'),
        text('sheet-info', sheet_x + 14, sheet_y + 48, '基本情報', 2, bold=True),
        *[node for index, (key, value) in enumerate(PLAN_INFO) for node in (
            text(f'sheet-info-{index}-k', sheet_x + 22, sheet_y + 70 + 19 * index, key, 2),
            text(f'sheet-info-{index}-v', sheet_x + 120, sheet_y + 70 + 19 * index, value, 2))],
        text('sheet-actions', sheet_x + 14, sheet_y + 70 + 19 * len(PLAN_INFO) + 10, 'アクション（順に実行）', 2, bold=True),
    ]
    for index in range(count - 1, -1, -1):
        # the front card (index 0) lowest and leftmost; each further back a step right and a step up
        is_front = index == 0
        nodes += action_abstract(f'a{index}-', sheet_x + 24 + step * index, sheet_y + stack_top - step * index, 4 + (count - index) * 4, is_front,
                                 handles=[handle('detail', 'out', 'right', 0.5)] if is_front else None)
    # how an action is made (a graph): a curve out of the heading of the actions, level through the sheet
    actions_y = sheet_y + 70 + 19 * len(PLAN_INFO) + 10 + 9
    nodes += [
        point('create-from', words_end(sheet_x + 14, 'アクション（順に実行）', bold=True) + WORDS_GAP, actions_y, 'right', 'out'),
        point('create-edge-in', sheet_x + sheet_w, actions_y, 'left'), point('create-edge', sheet_x + sheet_w, actions_y, 'right', 'out'),
        # under the sheet (between the sheet and the action read in full there is no room): the curve goes
        # down beside the sheet into the top of the label
        {'id': 'create-link', 'renderer': {'type': 'scene-link'}, 'position': {'x': sheet_x + sheet_w - 150, 'y': sheet_y + sheet_h + 64}, 'link': '/flow/plan/create',
         'data': {'title': '※ アクションの作り方', 'icon': 'workflow', 'tone': 'slate'}, 'handles': [handle('in', 'in', 'top', 0.7)]},
    ]
    # the second card of the stack (the row count action) leaves at its right edge, the strip of it seen
    second_right, second_y = sheet_x + 24 + step + ABSTRACT_W, sheet_y + stack_top - step + 24
    nodes.append(point('a1-detail', second_right, second_y, 'right', 'out'))
    # the action read in full, with what its parts mean (the region explained of the action figure)
    _, explained_y, explained_w, explained_h = action_explained_box()
    detail_x, detail_y = sheet_x + sheet_w + 140, sheet_y - 40
    card_mid = (-explained_y + CARD_H / 2) / explained_h          # the middle of the card, along the height of the region
    nodes += [
        {'id': 'action-detail', 'renderer': {'type': 'scene-embed'}, 'position': {'x': detail_x, 'y': detail_y}, 'size': {'width': explained_w, 'height': explained_h}, 'depth': 1,
         'data': {'scene': '/action/card', 'box': 'explained', 'isFrameHidden': True, 'isChromeHidden': True, 'title': 'テーブル比較アクション'}, 'handles': [handle('in', 'in', 'left', card_mid)]},
        caption('sheet-caption', sheet_x, sheet_y + sheet_h + 12, sheet_w, '検証計画：アクションのカードが重なる'),
    ]
    count_y = detail_y - 300                                    # above the action read in full (260 high)
    count_nodes, count_h = row_count_card('rc-', detail_x, count_y)
    count_nodes[0]['handles'] = [handle('in', 'in', 'left', 0.5)]
    nodes += count_nodes
    nodes.append(caption('rc-caption', detail_x + ROW_COUNT_W + 16, count_y + count_h / 2 - 10, 160, '行数比較アクション'))
    connections = [
        line('to-detail', ('a0-frame', 'detail'), ('action-detail', 'in'), renderer={'type': 'bezier'}, depth=LINE_OVER),   # over the sheet it leaves
        line('to-row-count', ('a1-detail', 'right'), ('rc-frame', 'in'), renderer={'type': 'bezier'}, depth=LINE_OVER),
        line('create-level', ('create-from', 'right'), ('create-edge-in', 'left'), renderer={'type': 'straight'}, depth=LINE_OVER, **PLAIN),
        line('create-line', ('create-edge', 'right'), ('create-link', 'in'), renderer={'type': 'bezier'}, depth=LINE_OVER),
    ]
    boxes = [region('plan-whole', -40, -340, detail_x + explained_w + 80, max(sheet_h, explained_h) + 420, 'すべて')]
    return boxes + nodes, connections

# ------------------------------------------------------------------ the details of an execution (a scene of the flow)

# An execution as it is inside (/flow/exec, opened by the label beside the execution in the flow), as
# db-migration-tool shows it (@react-doc-apps/db-migration/doc/chk_impl_ui.md#the-page-of-an-execution): its
# state and the plan it froze, then a row per action with a block per batch in its state. The tool opens a
# batch in a dialog; here a curve leaves one block for the card of that batch (its counts by outcome, its
# rows), and from each row a curve to what its outcome means and what is kept of the row
# (@react-doc-apps/db-migration/doc/chk_impl_action.md#what-becomes-of-a-row).
# in the colors of the tool's block map: clean green, rows not the same amber, failed red, waiting empty
BATCH_FILL = {'same': ('#22a35a', 'none'), 'diff': ('#f0a43a', 'none'), 'failed': ('#dc4c4c', 'none'), 'waiting': ('#ffffff', '#a3a3a3')}
BATCH_WORDS = {'same': 'すべて一致', 'diff': '一致しない行あり', 'failed': '失敗', 'waiting': '待機'}
EXEC_ACTION_LIST = [
    ('テーブル A → テーブル A′', ['same', 'same', 'diff']),
    ('テーブル B → テーブル B′', ['same', 'diff']),
    ('テーブル C → テーブル C′', ['same', 'same', 'same', 'same']),
    ('行数比較：テーブル A', ['same']),
]
BATCH_SHOWN = (1, 1)            # the action and the batch whose card is shown
BATCH_ROW_LIST = [
    ('same', '7cda…c12d', '一致', ''),
    ('different', 'f40d…e037', '不一致', '列 B：2024-01-01 ／ 2024-01-02'),
    ('missing', '53b0…6411', '欠落', 'キー「A-102」の行がない'),
    ('ambiguous', 'a8ff…a174', '複数該当', 'キー「A-210」の行が 2 つ'),
    ('failed', '671d…b2f9', '判定不可', 'キーが空'),
]
OUTCOME_EXPLAIN = {
    'same': ('一致：同じ', ['移行先の行が見つかり、比べた列がすべて同じ', '記録：移行元の行の ID、結果、移行先の行の ID']),
    'different': ('不一致：違う列がある', ['移行先の行が見つかり、比べた列のどれかが違う', '記録：違う列ごとに、移行元の値と移行先の値', '　（ステップを通したあとの値も）']),
    'missing': ('欠落：移行先にない', ['特定方法で探しても、移行先にその行がない', '記録：移行元の行の ID と、探したキー']),
    'ambiguous': ('複数該当：移行先に複数ある', ['同じキーの行が移行先に複数ある（移行先の異常）', '記録：当たった移行先の行の ID と、その数']),
    'failed': ('判定不可：判定できない', ['行を探せない、または列を比べられない', '　（キーが空、ステップが値を受け付けない など）', '記録：理由と原因（列、どちら側、値、ステップ）']),
}

def exec_detail_scene():
    nodes, lines_ = [], []
    # the execution, as a sheet
    sheet_w, row_top, row_h, cell, cell_gap, cell_x = 520, 124, 30, 18, 6, 250
    sheet_h = row_top + row_h * len(EXEC_ACTION_LIST) + 64
    nodes += [
        rect('exec-sheet', 0, 0, sheet_w, sheet_h, 0, '#ffffff', INK),
        text('exec-title', 14, 12, '検証実行', 2, bold=True, size='l'),
        text('exec-state', 22, 50, '状態：実行済み・一部が不合格', 2),
        text('exec-plan', 22, 70, '計画：移行元と移行先の比較（バージョン 2 を凍結）', 2),
        text('exec-actions', 14, 98, 'アクションとバッチ', 2, bold=True),
    ]
    shown = None
    for index, (name, batch_list) in enumerate(EXEC_ACTION_LIST):
        y = row_top + row_h * index
        nodes.append(text(f'exec-action{index}', 22, y, name, 2))
        for batch_index, state in enumerate(batch_list):
            fill, stroke = BATCH_FILL[state]
            x = cell_x + (cell + cell_gap) * batch_index
            nodes.append(rect(f'exec-batch{index}-{batch_index}', x, y + 1, cell, cell, 3, fill, stroke, width=1, radius=3))
            if (index, batch_index) == BATCH_SHOWN:
                shown = (x + cell, y + 1 + cell / 2)
    legend_y = row_top + row_h * len(EXEC_ACTION_LIST) + 14
    for index, state in enumerate(('same', 'diff', 'failed', 'waiting')):
        fill, stroke = BATCH_FILL[state]
        x = 22 + 122 * index
        nodes.append(rect(f'exec-legend{index}', x, legend_y + 3, 12, 12, 3, fill, stroke, width=1, radius=2))
        nodes.append(text(f'exec-legend{index}-words', x + 14, legend_y, BATCH_WORDS[state], 3))
    # the batch, as the tool opens it: its range and state, its counts by outcome, its rows
    batch_x, batch_y, batch_w = sheet_w + 130, -20, 560
    head_y, chip_y, table_y = batch_y + 40, batch_y + 70, batch_y + 108
    nodes += window('b-', batch_x, batch_y, batch_w, 0, 'バッチ 2／2：テーブル B → テーブル B′')
    nodes += [
        text('b-range', batch_x + 14, head_y, 'ID 8a2f…41c0 〜 最後　完了', 3),
    ]
    chip_x = batch_x + 14
    for index, (words, count) in enumerate((('検証', 200), ('一致', 195), ('不一致', 1), ('欠落', 2), ('複数該当', 1), ('判定不可', 1))):
        chip_w = 26 + 12 * len(words) + 8 * len(str(count))
        nodes.append(rect(f'b-chip{index}', chip_x, chip_y, chip_w, 24, 3, '#ffffff' if index else '#f0f0f0', '#d4d4d4', width=1, radius=12, text=f'{words} {count}', size='s'))
        chip_x += chip_w + 8
    nodes += [
        wshape('b-table-head', batch_x + 1, table_y, batch_w - 2, 24, 2, '#f5f5f5', '#e5e5e5', sides=['top', 'bottom']),
        text('b-col0', batch_x + 14, table_y + 3, '移行元の行', 3, bold=True),
        text('b-col1', batch_x + 140, table_y + 3, '結果', 3, bold=True),
        text('b-col2', batch_x + 236, table_y + 3, '差異（移行元／移行先）、または理由', 3, bold=True),
    ]
    explain_list = []
    for index, (outcome, row_id, words, detail) in enumerate(BATCH_ROW_LIST):
        y = table_y + 30 + 24 * index
        nodes += [text(f'b-row{index}-id', batch_x + 14, y, row_id, 3), text(f'b-row{index}-outcome', batch_x + 140, y, words, 3, bold=outcome != 'same')]
        if detail:
            nodes.append(text(f'b-row{index}-detail', batch_x + 236, y, detail, 3))
        title, line_list = OUTCOME_EXPLAIN[outcome]
        row_end = words_end(batch_x + 236, detail) if detail else words_end(batch_x + 140, words, bold=outcome != 'same')
        explain_list.append((outcome, title, line_list, (row_end + WORDS_GAP, y + 9)))
    batch_h = table_y + 30 + 24 * len(BATCH_ROW_LIST) + 6 - batch_y
    nodes[nodes.index(next(n for n in nodes if n['id'] == 'b-frame'))] = wshape('b-frame', batch_x, batch_y, batch_w, batch_h, 0, '#ffffff', '#a3a3a3')
    # a block of a batch opens its card; each outcome what it means and what is kept of the row
    nodes.append(point('exec-batch-from', *shown, 'right', 'out'))
    nodes.append(point('b-in', batch_x, batch_y + 16, 'left'))
    lines_.append(line('to-batch', ('exec-batch-from', 'right'), ('b-in', 'left'), renderer={'type': 'bezier'}, depth=LINE_OVER))
    explain_x = batch_x + batch_w + 120
    explain_nodes, explain_lines, bottom = explain_column('o-', explain_list, explain_x, -120, width=380, via_x=batch_x + batch_w)
    nodes += explain_nodes
    lines_ += explain_lines
    nodes += [
        caption('exec-sheet-caption', 0, sheet_h + 12, sheet_w, '検証実行：アクションごとのバッチ（ブロック 1 つが 1 バッチ）'),
        caption('b-caption', batch_x, batch_y + batch_h + 12, batch_w, 'バッチ：結果ごとの数と、移行元の行ごとの結果'),
    ]
    boxes = [region('exec-whole', -40, -160, explain_x + 380 + 80, max(bottom, sheet_h, batch_y + batch_h) + 220, 'すべて')]
    return boxes + nodes, lines_

# ------------------------------------------------------------------ figure: the flow of a migration check

# A swimlane diagram: a lane for each who acts (the operator, the tool, the databases), the steps one under
# another; what stands in a lane is a part of the parts figure, embedded at FLOW_K of its size. The operator
# gives the tool three separate things, the plan and two DB connections: they stand in the operator's lane,
# in a dashed frame named 作成 on its line, and one line gives them to the tool. The tool is drawn at each
# step in the state it is in (its places empty or holding something), each joined to the next by a vertical
# line; a database is drawn once, at the top of its lane, and its lifeline (dashed) goes down: what reaches
# it at a step (an API request, a fix) ends on its lifeline. The words of every step are in one box beside
# the lanes (a stack: its texts placed as they are measured).
FLOW_K = 0.7

FLOW_STEP_LIST = [
    ('検証計画と DB接続を作成', '担当者が移行検証計画と、移行元・移行先への 2 つの DB接続（接続プールでもよい）を作成する。3 つは別々のもの。計画は何をどう比べるかを書いた文書で、この 2 つの DB接続を使う。'),
    ('ツールに渡す', '担当者が 3 つを移行検証ツールに渡す。それぞれがツールの中の置き場所（空のときは破線）に入り、ツールは計画と結び付く。縦の線は、同じツールの状態の移り変わりを結ぶ。'),
    ('実行を作る', 'ツールの中に、計画から移行検証実行（インスタンス）が作られる（未実行）。実行は計画をその時点の内容で凍結して持つ。'),
    ('実行する', '実行すると、検証実行から API リクエストが DB接続を通って移行元と移行先へ出る。1 行ずつ読み比べ、結果が実行に書かれる（実行済み・一部が不合格）。どちらのデータも変えない。'),
    ('レポートを返す', '実行から検証レポート（Excel）を書き出し、担当者に返す。差異と欠落の行（失敗した行）が載っている。'),
    ('対応・修正', '担当者がレポートをもとに対応し、移行先のデータを修正する。'),
    ('派生して実行、完了', '前の実行から新しい実行を派生する（不合格だった行だけを、もう一度確かめる）。走らせて、すべて合格なら、移行は完了とする。'),
]

def part_size(box):
    _, _, w, h = PART_BOX[box]
    return w * FLOW_K, h * FLOW_K

def part_embed(nid, box, x, y, handles=None):
    w, h = part_size(box)
    return {'id': nid, 'renderer': {'type': 'scene-embed'}, 'position': {'x': x, 'y': y}, 'size': {'width': w, 'height': h}, 'depth': 1,
            'data': {'scene': '/parts/parts', 'box': box, 'isFrameHidden': True, 'isChromeHidden': True, 'title': PART_NAME[box]}, 'handles': handles or []}

def lane(nid, x, w, height, words):
    return {'id': nid, 'renderer': {'type': 'color-block'}, 'position': {'x': x, 'y': 0}, 'size': {'width': w, 'height': height},
            'style': {'fill': '#fafafa', 'stroke': '#d4d4d4'}, 'data': {'tone': 'slate', 'labelSide': 'top', 'itemList': [{'id': 'name', 'text': words, 'level': 2}]}, 'handles': []}

def pill(nid, cx, y, words, dark=False, handles=None, w=120):
    # an act of the operator (dark: the end), in a word or two
    h = 34
    return rect(nid, cx - w / 2, y, w, h, 4, '#262626' if dark else '#ffffff', INK if dark else EDGE, radius=h / 2, text=words, size='s', handles=handles)

def flow_text():
    k = FLOW_K
    step_x, step_w = 0, 110
    a_x, a_w = 120, 240
    b_x, b_w = 370, 480
    c_x, c_w = 860, 280
    right = c_x + c_w
    head = 56
    plan_w, plan_h = part_size('plan')
    con_w, con_h = part_size('conn')
    tool_w, tool_h = part_size('tool')
    rep_w, rep_h = part_size('report')
    db_w, db_h = part_size('db-source')
    plan_cx = a_x + a_w / 2                                  # what the operator makes, does and is given
    tool_x = b_x + 90                                        # the left of the tool (room for a word at its left)
    tool_cx = tool_x + tool_w / 2
    place = {key: tuple(value * k for value in box) for key, box in tool_place(0, 0).items()}   # in the tool, scaled
    db_x = (c_x + 30, c_x + 160)
    life_x = [x + db_w / 2 for x in db_x]                    # the lifelines of the two databases
    nodes, connections, tops = [], [], []
    top_handle, bottom_handle = handle('top', 'in', 'top'), handle('bottom', 'out', 'bottom')

    def tool_at(nid, box, y):
        # the tool in a state, at y; answers where it ends
        nodes.append(part_embed(nid, box, tool_x, y, [top_handle, bottom_handle]))
        return y + tool_h

    def requests(p, y):
        # an execution running (the tool at y): its requests leave the connections, to the lifelines
        for index in (0, 1):
            cx, cy, cw, ch = place[f'conn{index + 1}']
            nodes.append(point(f'{p}-out{index + 1}', tool_x + cx + cw, y + cy + ch / 2, 'right', 'out'))
            nodes.append(point(f'{p}-db{index + 1}', life_x[index], y + cy + ch / 2, 'left'))
            # as thin as the line it goes on from, drawn in the tool at FLOW_K of its size
            connections.append(line(f'{p}-request{index + 1}', (f'{p}-out{index + 1}', 'right'), (f'{p}-db{index + 1}', 'left'), style={'stroke': '#737373', 'strokeWidth': round(1.5 * FLOW_K, 2)}))

    def exec_left(p, y):
        # a report leaves the execution, at its left (the tool at y)
        ex, ey, ew, eh = place['exec']
        nodes.append(point(f'{p}-report', tool_x + ex, y + ey + eh / 2, 'left', 'out'))
        return f'{p}-report'

    def exec_side(nid, y, offset, direction):
        # a point of the left side of the execution of the tool at y
        ex, ey, ew, eh = place['exec']
        nodes.append(point(nid, tool_x + ex, y + ey + eh * offset, 'left', direction))
        return nid

    # STEP 1: the operator makes three separate things (a dashed frame named 作成 round them); the tool,
    # its places empty; the databases there from the start
    top = head; tops.append(top)
    pad, gap = 16, 24
    made_w, made_h = pad + plan_w + gap + con_w + pad, 20 + plan_h + pad
    made_x, made_y = plan_cx - made_w / 2, top + 30
    plan_x, plan_y = made_x + pad, made_y + 20
    nodes.append(rect('made', made_x, made_y, made_w, made_h, 0, 'none', '#737373', width=1, radius=8, dashed=True, handles=[handle('give', 'out', 'right')]))
    nodes.append(text('made-label', made_x + 10, made_y - 9.5, '作成', 2, bold=True, fill='#fafafa'))
    nodes.append(part_embed('made-plan', 'plan', plan_x, plan_y, [handle('detail', 'out', 'top', 0.35)]))
    nodes.append(part_embed('made-conn1', 'conn', plan_x + plan_w + gap, plan_y))
    nodes.append(part_embed('made-conn2', 'conn', plan_x + plan_w + gap, plan_y + plan_h - con_h))
    tool1_y = top + 24
    end = tool_at('tool-empty', 'tool', tool1_y)
    nodes.append(point('tool-empty-take', tool_x, tool1_y + place['plan'][1] + place['plan'][3] / 2, 'left'))
    connections.append(line('give', ('made', 'give'), ('tool-empty-take', 'left'), '渡す'))
    # the plan as first drawn says where its details are: a curve out of it to a label leading to them
    # above the lanes, the curve rising out of the top of the plan to it (the user's sketch)
    nodes.append({'id': 'plan-detail-link', 'renderer': {'type': 'scene-link'}, 'position': {'x': a_x + a_w * 0.55, 'y': -110}, 'link': '/flow/plan',
                  'data': {'title': '※ 詳しくは：検証計画の中身', 'icon': 'file', 'tone': 'slate'}, 'handles': [handle('in', 'in', 'left')]})
    connections.append(line('plan-detail', ('made-plan', 'detail'), ('plan-detail-link', 'in'), renderer={'type': 'bezier'}))
    db_y = top + 40
    for index, box in enumerate(('db-source', 'db-target')):
        nodes.append(part_embed(box, box, db_x[index], db_y))
    # STEP 2: given to the tool, each to its place
    top = end + 30; tops.append(top)
    tool2_y = top + 50
    end = tool_at('tool-given', 'tool-given', tool2_y)
    connections.append(line('bind', ('tool-empty', 'bottom'), ('tool-given', 'top'), '計画と DB接続を設定'))
    # STEP 3: an execution made, not run
    top = end + 30; tops.append(top)
    tool3_y = top + 50
    end = tool_at('tool-made', 'tool-exec-new', tool3_y)
    # the execution as first drawn leads to its details: a line out of its right, level through the tool, then
    # a curve across the lanes to a label beyond them (the user's sketch)
    ex, ey, ew, eh = place['exec']
    exec_mid = tool3_y + ey + 34
    nodes += [
        point('exec-detail-from', tool_x + ex + ew, exec_mid, 'right', 'out'),
        point('exec-detail-edge-in', tool_x + tool_w, exec_mid, 'left'), point('exec-detail-edge', tool_x + tool_w, exec_mid, 'right', 'out'),
        {'id': 'exec-detail-link', 'renderer': {'type': 'scene-link'}, 'position': {'x': c_x + c_w + 60, 'y': exec_mid + 34}, 'link': '/flow/exec',
         'data': {'title': '※ 詳しくは：検証実行の中身', 'icon': 'file', 'tone': 'slate'}, 'handles': [handle('in', 'in', 'left')]},
    ]
    connections += [
        line('exec-detail-level', ('exec-detail-from', 'right'), ('exec-detail-edge-in', 'left'), renderer={'type': 'straight'}, depth=LINE_OVER, **PLAIN),
        line('exec-detail', ('exec-detail-edge', 'right'), ('exec-detail-link', 'in'), renderer={'type': 'bezier'}, depth=LINE_OVER),
    ]
    connections.append(line('make1', ('tool-given', 'bottom'), ('tool-made', 'top'), '実行を作る'))
    # STEP 4: run: its API requests go out through the connections to the databases
    top = end + 30; tops.append(top)
    tool4_y = top + 50
    end = tool_at('tool-run', 'tool-exec', tool4_y)
    connections.append(line('run1', ('tool-made', 'bottom'), ('tool-run', 'top'), '実行する'))
    requests('r1', tool4_y)
    report_from = exec_left('r1', tool4_y)
    # STEP 5: the report written from it, given to the operator
    top = end + 30; tops.append(top)
    report_y = top + 40
    nodes.append(part_embed('report1', 'report', plan_cx - rep_w / 2, report_y, [handle('in', 'in', 'top'), handle('out', 'out', 'bottom')]))
    connections.append(line('give1', (report_from, 'left'), ('report1', 'in'), '書き出して返す'))
    # STEP 6: the operator deals with it: fixes the target database
    top = report_y + rep_h + 30; tops.append(top)
    fix_y = top + 36
    nodes.append(pill('fix', plan_cx, fix_y, '修正', handles=[handle('in', 'in', 'top'), handle('out', 'out', 'right')]))
    nodes.append(point('fix-db', life_x[1], fix_y + 17, 'left'))
    connections.append(line('look', ('report1', 'out'), ('fix', 'in'), '対応'))
    connections.append(line('fix-line', ('fix', 'out'), ('fix-db', 'left')))
    # STEP 7: the same tool makes another execution and runs it; all pass, the migration is done
    top = fix_y + 34 + 40; tops.append(top)
    tool7_y = top + 40
    end = tool_at('tool-again', 'tool-exec-pass', tool7_y)
    requests('r2', tool7_y)
    report2_from = exec_left('r2', tool7_y)
    # derived from the first: a line from it, under the report it gave, to the second, above the one it gives
    connections.append(line('derive', (exec_side('derive-from', tool4_y, 0.85, 'out'), 'left'), (exec_side('derive-to', tool7_y, 0.2, 'in'), 'left'), '派生'))
    connections[-1]['label'].update({'isPositionSet': True, 'position': 0.36})   # well above the line of 修正 crossing it
    report2_y = end + 30
    nodes.append(part_embed('report2', 'report-pass', plan_cx - rep_w / 2, report2_y, [handle('in', 'in', 'top'), handle('out', 'out', 'bottom')]))
    connections.append(line('give2', (report2_from, 'left'), ('report2', 'in'), '書き出して返す'))
    done_y = report2_y + rep_h + 50
    nodes.append(pill('done', plan_cx, done_y, '移行完了', dark=True, handles=[handle('in', 'in', 'top')]))
    connections.append(line('done-line', ('report2', 'out'), ('done', 'in'), 'すべて合格'))
    bottom = done_y + 34 + 30

    # the lanes, the steps, the lifelines (behind what stands in them)
    back = [
        lane('lane-step', step_x, step_w, bottom, 'STEP'),
        lane('lane-operator', a_x, a_w, bottom, '{{icon:user}} 担当者'),
        lane('lane-tool', b_x, b_w, bottom, '{{icon:server}} 移行検証ツール'),
        lane('lane-database', c_x, c_w, bottom, '{{icon:database}} データベース'),
    ]
    for index, x in enumerate(life_x):
        # 2px, dashed: as strong as the lines reaching it
        back.append(rect(f'lifeline{index + 1}', x - 1, db_y + db_h, 12, bottom - 16 - db_y - db_h, 0, 'none', '#8a8a8a', width=2, sides=['left'], dashed=True))
    for index, (title, _) in enumerate(FLOW_STEP_LIST):
        y = tops[index]
        back.append(rect(f'step{index + 1}-line', 0, y, right, 12, 0, 'none', '#d4d4d4', width=1, sides=['top'], dashed=True))
        back.append(text(f'step{index + 1}', 10, y + 12, f'STEP {index + 1}', 2, bold=True, size='m'))
        back.append(text(f'step{index + 1}-title', 10, y + 36, title, 2, width=step_w - 16))

    # the words of every step, in one box beside the lanes: a stack of texts (its title, then for each step
    # its head and its words), placed by the stack as they are measured
    box_x, box_w = right + 40, 420
    held = []
    for index, (title, body) in enumerate(FLOW_STEP_LIST):
        head_node = text(f'steps-{index + 1}-head', 0, 0, ('\n' if index else '') + f'STEP {index + 1}　{title}', 3, bold=True, size='m', width=box_w - 24)
        words_node = text(f'steps-{index + 1}-text', 0, 0, body, 3, size='m', width=box_w - 24)
        for node in (head_node, words_node):
            node.pop('position')
            held.append(node)
    words = [{'id': 'steps', 'renderer': {'type': 'card-stack'}, 'position': {'x': box_x, 'y': 0}, 'size': {'width': box_w, 'height': 'auto'},
              'data': {'title': '移行検証の流れ', 'tone': 'slate', 'isCountHidden': True, 'gap': 2},
              'contain': {'nodeIdList': [node['id'] for node in held]}, 'handles': []}] + held

    boxes = [
        region('whole', -40, -150, box_x + box_w + 80, bottom + 190, 'すべて'),
        region('lanes', 0, 0, right, bottom, 'スイムレーン'),
    ]
    detail_nodes, detail_lines = plan_detail_scene()
    exec_nodes, exec_lines = exec_detail_scene()
    return f'''# 移行検証の流れ: スイムレーン図。レーンは縦（担当者、移行検証ツール、データベース）、手順（STEP 1〜7）が上から下へ縦を区切る。
# レーンは color-block、レーンに立つものは migration-check-run-parts の部品を scene-embed（box）で {FLOW_K} 倍に埋め込む。
# 担当者がツールに渡すのは別々の 3 つ（検証計画、DB接続 2 つ）: 担当者のレーンに置き、「作成」と書いた破線の枠で囲む。1 本の線（渡す）でツールへ。
# ツールは手順ごとにその時の状態で描き（置き場所が空なら破線、入ったものはそこに）、縦の線で次の状態と結ぶ。実行中は API リクエストの線が
# DB接続からデータベースへ出る。データベースはレーンの上に 1 度だけ描き、破線の生存線（2px）を下へ伸ばす: 届く線はその生存線で終わる。
# 手順の説明は右の 1 つの箱にまとめる。線の端に物がないところは、何も描かない 12×12 の点（point）で受ける。
# 白・黒・灰色だけ。生成: script-figure/migration_check_figures.py
version: 1
title: 移行検証の流れ
mountList:
  - path: /parts
    label: 移行検証の部品
    from: {{ asset: {{ store: local, itemId: {ITEM_PARTS} }} }}
  - path: /action
    label: テーブル比較アクション
    from: {{ asset: {{ store: local, itemId: {ITEM_ACTION} }} }}
sceneList:
  - path: /flow
    label: 移行検証の流れ
    title: 移行検証の流れ
    diagram:
{CONNECTION_DEFAULT}
      nodes:
{lines(boxes + back + nodes + words)}
      connections:
{lines(connections)}
  # an execution as it is inside: opened by the label beside the execution in the flow (scene-link)
  - path: /flow/exec
    label: 検証実行の中身
    title: 検証実行の中身
    diagram:
{CONNECTION_DEFAULT}
      nodes:
{lines(exec_nodes)}
      connections:
{lines(exec_lines)}
  # how an action is made (opened by the label beside the heading of the actions in the plan's details)
  - path: /flow/plan/create
    label: アクションの作り方
    title: アクションの作り方
    diagram:
      nodes:
{lines([mermaid_card('create-graph', 0, 0, 1000, ITEM_CREATION, 'アクションができるまで')])}
  # the plan as it is inside: opened by the label under the plan in the flow (scene-link)
  - path: /flow/plan
    label: 検証計画の中身
    title: 検証計画の中身
    diagram:
{CONNECTION_DEFAULT}
      nodes:
{lines(detail_nodes)}
      connections:
{lines(detail_lines)}
'''

FIGURE_LIST = [
    (ITEM_CREATION, 'migration-check-action-creation', creation_text),
    (ITEM_JUDGMENT, 'migration-check-action-column-judgment', judgment_text),
    (ITEM_PARTS, 'migration-check-run-parts', parts_text),
    (ITEM_FLOW, 'migration-check-flow', flow_text),
    (ITEM_RUN, 'migration-check-run', run_text),
    (ITEM_ACTION, 'migration-check-action-table-comparison', action_text),
    (ITEM_PLAN, 'migration-check-plan-document', plan_text),
]

def head_hash(item_id):
    # the hash of the head of an item, as its item.yaml says (the asset layer refuses a write over another)
    path = glob.glob(os.path.join(OBJECT_DIR, 'item', '*', '*', item_id, 'item.yaml'))[0]
    text = open(path, encoding='utf-8').read()
    head = re.search(r'^versionIdHead: (\S+)', text, re.M).group(1)
    block = text[text.index(f'versionId: {head}'):]
    return re.search(r'hash: ([0-9a-f]+)', block).group(1)

def post(base, item_id, body):
    data = json.dumps({'store': 'local', 'itemId': item_id, 'hashBase': head_hash(item_id), 'note': 'written by script-figure/migration_check_figures.py', 'text': body}).encode()
    request = urllib.request.Request(f'{base}/__doc-asset/item/update', data=data, headers={'Content-Type': 'application/json'}, method='POST')
    try:
        with urllib.request.urlopen(request) as response: return json.loads(response.read())
    except urllib.error.HTTPError as error: return json.loads(error.read())

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description='write the figures of the migration check')
    parser.add_argument('--out', help='a folder to write the texts into')
    parser.add_argument('--post', help='a dev server of this doc page, e.g. http://localhost:45182')
    option = parser.parse_args()
    if not option.out and not option.post: parser.error('give --out or --post')
    for item_id, name, build in FIGURE_LIST:
        body = build()
        if option.out:
            os.makedirs(option.out, exist_ok=True)
            open(os.path.join(option.out, f'{name}.yaml'), 'w', encoding='utf-8').write(body)
        if option.post:
            answer = post(option.post.rstrip('/'), item_id, body)
            print(name, answer.get('code'), answer.get('message') or '')
