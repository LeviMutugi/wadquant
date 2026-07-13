import io
import sys
import json
import base64
import traceback

def run_code(code_str: str) -> dict:
    # Setup stdout and stderr capture
    stdout_buf = io.StringIO()
    stderr_buf = io.StringIO()
    
    # Store old stdout/stderr
    old_stdout = sys.stdout
    old_stderr = sys.stderr
    
    sys.stdout = stdout_buf
    sys.stderr = stderr_buf
    
    plots = []
    
    # Set non-interactive Agg backend for matplotlib before any import to prevent GUI crashes
    try:
        import matplotlib
        matplotlib.use('Agg')
        import matplotlib.pyplot as plt
    except ImportError:
        plt = None

    # Run namespace
    namespace = {}
    
    try:
        # Execute user code
        exec(code_str, globals(), namespace)
        
        # Capture and close any open matplotlib figures
        if plt:
            fig_nums = plt.get_fignums()
            for num in fig_nums:
                fig = plt.figure(num)
                buf = io.BytesIO()
                fig.savefig(buf, format='png', bbox_inches='tight')
                buf.seek(0)
                img_str = base64.b64encode(buf.read()).decode('utf-8')
                plots.append(img_str)
            plt.close('all')
            
    except Exception:
        traceback.print_exc(file=sys.stderr)
        
    finally:
        # Restore stdout/stderr
        sys.stdout = old_stdout
        sys.stderr = old_stderr
        
    return {
        "stdout": stdout_buf.getvalue(),
        "stderr": stderr_buf.getvalue(),
        "plots": plots
    }

if __name__ == "__main__":
    # Read python code from standard input
    code = sys.stdin.read()
    res = run_code(code)
    print(json.dumps(res))
