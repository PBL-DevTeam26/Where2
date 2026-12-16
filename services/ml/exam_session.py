"""Run notebook cells in one isolated IPython kernel without changing Colab's environment."""

import atexit
import hashlib
import os
import subprocess
import sys
import venv

from IPython.display import display
from jupyter_client import KernelManager


def start_exam_session(assets, shell):
    environment = assets.parent / '.explorexp_exam_env'
    if sys.version_info[:2] not in ((3, 12), (3, 13)):
        raise RuntimeError('Vælg en Python 3.13-runtime eller en kompatibel Python 3.12-runtime i Colab.')
    python = environment / ('Scripts/python.exe' if os.name == 'nt' else 'bin/python')
    requirements = assets / 'exam_requirements.txt'
    fingerprint = hashlib.sha256(requirements.read_bytes()).hexdigest() + '-' + str(sys.version_info[:2])
    marker = environment / 'explorexp_requirements.txt'
    if not python.is_file():
        venv.EnvBuilder(with_pip=True).create(environment)
    if not marker.is_file() or marker.read_text() != fingerprint:
        subprocess.check_call([str(python), '-m', 'pip', 'install', '--disable-pip-version-check', '-q', '-r',
                               str(requirements)])
        marker.write_text(fingerprint)
    previous = getattr(shell, '_explorexp_exam_stop', None)
    if previous:
        previous()
        atexit.unregister(previous)

    manager = KernelManager(kernel_name='python3')
    manager.kernel_spec.argv = [str(python), '-m', 'ipykernel_launcher', '-f', '{connection_file}']
    environment_variables = {**os.environ, 'PYTHONPATH': str(assets / 'services/ml'),
                             'MPLCONFIGDIR': str(environment / 'matplotlib'),
                             'OMP_NUM_THREADS': '1', 'TF_NUM_INTRAOP_THREADS': '2', 'TF_NUM_INTEROP_THREADS': '1',
                             'CUDA_VISIBLE_DEVICES': '-1', 'TF_CPP_MIN_LOG_LEVEL': '2'}
    manager.start_kernel(cwd=str(assets), env=environment_variables)
    client = manager.blocking_client()
    client.start_channels()

    def stop():
        client.stop_channels()
        if manager.has_kernel:
            manager.shutdown_kernel(now=True)

    shell._explorexp_exam_stop = stop
    atexit.register(stop)
    client.wait_for_ready(timeout=90)

    def run_cell(_line, source):
        message_id = client.execute(source, allow_stdin=False)
        error = None
        while True:
            message = client.get_iopub_msg(timeout=180)
            if message['parent_header'].get('msg_id') != message_id:
                continue
            kind, content = message['msg_type'], message['content']
            if kind == 'stream':
                print(content['text'], end='', file=sys.stderr if content['name'] == 'stderr' else sys.stdout)
            elif kind in ('display_data', 'execute_result'):
                display(content['data'], raw=True, metadata=content.get('metadata', {}))
            elif kind == 'error':
                error = '\n'.join(content['traceback'])
            elif kind == 'status' and content['execution_state'] == 'idle':
                break
        if error:
            raise RuntimeError(error)

    shell.register_magic_function(run_cell, magic_kind='cell', magic_name='exam')
