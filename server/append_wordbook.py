from flask import Flask, request, jsonify
from flask_cors import CORS
from openpyxl import load_workbook
from io import BytesIO
import os
import tempfile
from filelock import FileLock

app = Flask(__name__)
CORS(app)

BASE_DIR = os.path.dirname(__file__)
DATA_DIR = os.path.join(BASE_DIR, 'data')
if not os.path.isdir(DATA_DIR):
    os.makedirs(DATA_DIR, exist_ok=True)

TARGET_FILE = os.path.join(DATA_DIR, 'wordbook.xlsx')
LOCK_FILE = TARGET_FILE + '.lock'

@app.route('/append_wordbook', methods=['POST'])
def append_wordbook():
    # 接收上传的 xlsx 文件
    uploaded = request.files.get('file')
    if not uploaded:
        return jsonify({'success': False, 'msg': 'no file uploaded'}), 400

    try:
        content = uploaded.read()
        wb_new = load_workbook(filename=BytesIO(content))
    except Exception as e:
        return jsonify({'success': False, 'msg': f'failed to read uploaded xlsx: {e}'}), 400

    # 若目标文件不存在，直接保存上传的文件为目标文件
    if not os.path.exists(TARGET_FILE):
        tmpfd, tmppath = tempfile.mkstemp(suffix='.xlsx', dir=DATA_DIR)
        os.close(tmpfd)
        with open(tmppath, 'wb') as f:
            f.write(content)
        os.replace(tmppath, TARGET_FILE)
        return jsonify({'success': True, 'path': TARGET_FILE, 'appended': True})

    # 目标存在，则在文件锁保护下打开并追加
    lock = FileLock(LOCK_FILE)
    try:
        with lock:
            wb_exist = load_workbook(TARGET_FILE)
            ws_exist = wb_exist.active
            ws_new = wb_new.active

            # 读取新表的所有行values
            rows_new = list(ws_new.iter_rows(values_only=True))
            if not rows_new:
                return jsonify({'success': False, 'msg': 'uploaded file empty'}), 400

            # 判断是否需要跳过新表头（当两个表头完全相同时跳过第一行）
            skip_first = False
            if ws_exist.max_row >= 1:
                header_exist = tuple(next(ws_exist.iter_rows(min_row=1, max_row=1, values_only=True)))
                header_new = tuple(rows_new[0])
                if header_exist == header_new:
                    skip_first = True

            start_idx = 1 if skip_first else 0
            appended_count = 0
            for r in rows_new[start_idx:]:
                # 直接追加，不在服务器去重（按你的要求）
                ws_exist.append(r)
                appended_count += 1

            # 保存到临时文件再原子替换（带重试与回退以处理 Windows 上的权限/文件占用问题）
            tmpfd, tmppath = tempfile.mkstemp(suffix='.xlsx', dir=DATA_DIR)
            os.close(tmpfd)
            wb_exist.save(tmppath)

            replaced = False
            last_err = None
            # 重试几次，等待可能的文件释放
            import time
            for attempt in range(5):
                try:
                    os.replace(tmppath, TARGET_FILE)
                    replaced = True
                    break
                except PermissionError as e:
                    last_err = e
                    time.sleep(0.4)
                except OSError as e:
                    last_err = e
                    time.sleep(0.4)

            if not replaced:
                # 回退策略：尝试删除原临时并将临时文件保留为带时间戳的备份文件
                try:
                    ts = time.strftime('%Y%m%dT%H%M%S')
                    fallback = os.path.join(DATA_DIR, f'wordbook_fallback_{ts}.xlsx')
                    os.replace(tmppath, fallback)
                    return jsonify({'success': True, 'path': fallback, 'appended': True, 'count': appended_count, 'warning': 'replace_failed_saved_fallback', 'error': str(last_err)})
                except Exception as e:
                    # 最后尝试写入目标位置直接失败，返回错误
                    return jsonify({'success': False, 'msg': f'append failed during final replace: {e}', 'error': str(last_err)}), 500

        return jsonify({'success': True, 'path': TARGET_FILE, 'appended': True, 'count': appended_count})
    except Exception as e:
        return jsonify({'success': False, 'msg': f'append failed: {e}'}), 500


@app.route('/append_term', methods=['POST'])
def append_term():
    """Append a term to a simple txt file under server/data/terms.txt in format: source|||target\n"""
    source = request.form.get('source') or (request.json and request.json.get('source'))
    target = request.form.get('target') or (request.json and request.json.get('target'))
    if not source or not target:
        return jsonify({'success': False, 'msg': 'source and target are required'}), 400

    terms_file = os.path.join(DATA_DIR, 'terms.txt')
    try:
        # 确保目录存在（已在模块顶部创建）
        # 以追加模式写入，每次一行，格式为 source|||target
        with open(terms_file, 'a', encoding='utf-8') as f:
            f.write(f"{source}|||{target}\n")
        return jsonify({'success': True, 'path': terms_file})
    except Exception as e:
        return jsonify({'success': False, 'msg': f'failed to write term: {e}'}), 500


if __name__ == '__main__':
    # 仅在本地开发时使用内置服务器
    app.run(host='127.0.0.1', port=5678, debug=True)
