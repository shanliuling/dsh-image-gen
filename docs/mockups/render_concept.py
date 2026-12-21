from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

OUT = Path(__file__).with_name('provider-settings-concept')
FONT = 'C:/Windows/Fonts/msyh.ttc'
FONT_BOLD = 'C:/Windows/Fonts/msyhbd.ttc'

def font(size, bold=False):
    return ImageFont.truetype(FONT_BOLD if bold else FONT, size)

def text(draw, xy, value, size=18, fill='#20242b', bold=False, anchor=None):
    draw.text(xy, value, font=font(size, bold), fill=fill, anchor=anchor)

def rounded(draw, box, radius=12, fill='#ffffff', outline=None, width=1):
    draw.rounded_rectangle(box, radius=radius, fill=fill, outline=outline, width=width)

def badge(draw, x, y, label, color, bg):
    w = int(draw.textlength(label, font=font(14, True))) + 28
    rounded(draw, (x, y, x + w, y + 28), 14, bg)
    draw.ellipse((x + 9, y + 10, x + 15, y + 16), fill=color)
    text(draw, (x + 21, y + 14), label, 14, color, True, 'lm')
    return w

def field(draw, x, y, w, label, value, full=False):
    text(draw, (x, y), label, 13, '#69717d', True)
    rounded(draw, (x, y + 24, x + w, y + 64), 7, '#ffffff', '#d6dae1')
    text(draw, (x + 12, y + 44), value, 14, '#20242b', anchor='lm')

def row(draw, x, y, w, title, meta, status, logo, expanded=False, missing=False, local=False, mode='video'):
    h = 68 if not expanded else 244
    rounded(draw, (x, y, x + w, y + h), 10, '#ffffff', '#e5e7eb')
    text(draw, (x + 18, y + 34), logo, 16, '#3578f6', True, 'mm')
    draw.rounded_rectangle((x + 10, y + 10, x + 46, y + 46), radius=8, fill='#ffffff', outline='#e5e7eb', width=1)
    text(draw, (x + 28, y + 28), logo, 16, '#3578f6', True, 'mm')
    text(draw, (x + 62, y + 24), title, 16, '#20242b', True, 'lm')
    if local:
        badge(draw, x + 62 + int(draw.textlength(title, font=font(16, True))) + 12, y + 10, '本地', '#6d43b7', '#f4efff')
    else:
        badge(draw, x + 62 + int(draw.textlength(title, font=font(16, True))) + 12, y + 10, status, '#a56000' if missing else '#11834b', '#fff6e8' if missing else '#eaf8f0')
    text(draw, (x + 62, y + 48), meta, 13, '#69717d', 'lm')
    text(draw, (x + w - 24, y + 34), '⌃' if expanded else '⌄', 18, '#9199a4', anchor='mm')
    if expanded:
        draw.line((x, y + 68, x + w, y + 68), fill='#e5e7eb', width=1)
        prefix = '视频' if mode == 'video' else '图片'
        field(draw, x + 62, y + 88, 330, f'{prefix} Key', '••••••••••••••••')
        field(draw, x + 412, y + 88, 330, f'{prefix}模型', meta.split(' · ')[0])
        field(draw, x + 62, y + 170, 680, f'{prefix} Endpoint', 'https://generativelanguage.googleapis.com')
        text(draw, (x + 62, y + 226), '复制凭据是一次性便捷操作，图片和视频配置仍独立保存。' if mode == 'video' else '模型、Endpoint 和输出参数按图片渠道独立保存。', 12, '#69717d')

def render(active):
    W, H = 1400, 1180
    im = Image.new('RGB', (W, H), '#f7f8fa')
    d = ImageDraw.Draw(im)
    x, w = 205, 990
    text(d, (x, 52), '概念稿 · 不改生产代码', 14, '#3578f6', True)
    rounded(d, (x - 10, 39, x + 176, 70), 16, '#edf4ff', '#cfe0ff')
    text(d, (x + 12, 55), '概念稿 · 不改生产代码', 13, '#3578f6', True, 'lm')
    text(d, (x, 112), '生成设置', 28, '#20242b', True)
    text(d, (x, 151), '图片和视频分开管理。先看已配置渠道，需要时再展开某个渠道修改 Key、地址和模型。', 15, '#69717d')
    d.line((x, 204, x + w, 204), fill='#e5e7eb', width=1)
    text(d, (x + 5, 187), '图片生成', 16, '#69717d', True)
    text(d, (x + 118, 187), '视频生成', 16, '#20242b' if active == 'video' else '#69717d', True)
    active_x = x + (116 if active == 'video' else 0)
    d.rounded_rectangle((active_x + 2, 202, active_x + 93, 205), radius=2, fill='#3578f6')

    y = 236
    rounded(d, (x, y, x + w, y + 92), 12, '#ffffff', '#e5e7eb')
    if active == 'video':
        text(d, (x + 20, y + 30), '视频渠道', 18, '#20242b', True)
        text(d, (x + 20, y + 58), '视频 Key、Endpoint 和模型独立保存，不自动读取图片凭据。', 13, '#69717d')
        badge(d, x + 650, y + 31, '2 个可用', '#11834b', '#eaf8f0')
        rounded(d, (x + 770, y + 22, x + 960, y + 62), 7, '#ffffff', '#d6dae1')
        text(d, (x + 785, y + 42), '默认：Gemini Omni 　⌄', 13, '#20242b', anchor='lm')
        section = '原生视频渠道'
        rows = [
            ('Google Gemini Omni', 'gemini-omni-1.2-flash · 独立视频凭据', 'G', True, False, False),
            ('Wan', 'wan3.0-video · DashScope', 'W', False, False, False),
            ('Kling', '填写独立视频 Key 后启用', 'K', False, True, False),
            ('OpenAI 兼容视频', '通用 /videos 接口，可添加多个中转渠道', '中', False, True, False),
        ]
    else:
        text(d, (x + 20, y + 30), '图片渠道', 18, '#20242b', True)
        text(d, (x + 20, y + 58), '3 个渠道已配置，其他渠道保持收起，不占用首屏空间。', 13, '#69717d')
        badge(d, x + 650, y + 31, '3 个可用', '#11834b', '#eaf8f0')
        rounded(d, (x + 770, y + 22, x + 960, y + 62), 7, '#ffffff', '#d6dae1')
        text(d, (x + 785, y + 42), '默认：Google Gemini 　⌄', 13, '#20242b', anchor='lm')
        section = '已配置的图片渠道'
        rows = [
            ('Google Gemini', 'gemini-2.5-flash-image · api.google.com', 'G', True, False, False),
            ('OpenAI', 'gpt-image-1.5 · api.openai.com', 'O', False, False, False),
            ('OpenAI 兼容 · 中转站', 'Qwen-Image · https://relay.example/v1', '中', False, False, False),
        ]
    y += 120
    section_count = 4 if active == 'video' else 3
    text(d, (x, y), section, 16, '#20242b', True)
    text(d, (x + 155, y), str(section_count), 13, '#69717d')
    rounded(d, (x + 785, y - 8, x + 853, y + 22), 14, '#edf4ff', '#b8d0ff')
    text(d, (x + 819, y + 7), '已配置', 12, '#3578f6', True, 'mm')
    rounded(d, (x + 862, y - 8, x + 940, y + 22), 14, '#ffffff', '#d6dae1')
    text(d, (x + 901, y + 7), '全部 6', 12, '#69717d', True, 'mm')
    y += 36
    for index, item in enumerate(rows):
        title, meta, logo, expanded, missing, local = item
        row(d, x, y, w, title, meta, '已配置', logo, expanded, missing, local, active)
        y += 68 if not expanded else 244
        y += 10
    if active == 'video':
        text(d, (x, y + 9), '本地视频工作流', 16, '#20242b', True)
        rounded(d, (x, y + 38, x + w, y + 106), 10, '#ffffff', '#e5e7eb')
        text(d, (x + 28, y + 72), 'C', 16, '#6d43b7', True, 'mm')
        text(d, (x + 62, y + 66), 'ComfyUI', 16, '#20242b', True, 'lm')
        badge(d, x + 150, y + 52, '本地', '#6d43b7', '#f4efff')
        text(d, (x + 62, y + 91), '地址 + 视频工作流，不需要 API Key', 13, '#69717d', 'lm')
        text(d, (x + w - 24, y + 72), '⌄', 18, '#9199a4', anchor='mm')
        y += 130
    rounded(d, (x, y + 12, x + w, y + 98), 10, '#ffffff', '#e5e7eb')
    text(d, (x + 20, y + 40), '工作区保存', 16, '#20242b', True)
    text(d, (x + 20, y + 70), '☑ 图片保存到工作区　　 ☑ 视频保存到工作区　　 两项独立生效，目录设置只出现一次。', 13, '#20242b')
    out = OUT.with_name(f'{OUT.name}-{active}.png')
    im.save(out)
    print(out)

render('image')
render('video')
